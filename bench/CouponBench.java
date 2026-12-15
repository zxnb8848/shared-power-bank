import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Coupon claim load test: same batch of users against the Redis-first and DB-only entries, compare P99.
 * (ASCII-only source so the single-file launcher works on Windows where default charset is GBK.)
 *
 * java -Xmx512m bench/CouponBench.java --threads=300 --users=3000 --stock=1000 --rounds=3 \
 *   --paths=/api/coupon/claim-lock,/api/coupon/claim-naive,/api/coupon/claim,/api/coupon/claim-async
 */
public class CouponBench {

    private static final String ASYNC_PATH = "/api/coupon/claim-async";
    private static final String REDIS_PATH = "/api/coupon/claim";
    private static final String NAIVE_PATH = "/api/coupon/claim-naive";

    public static void main(String[] args) throws Exception {
        Map<String, String> opt = parse(args);
        String host = opt.getOrDefault("host", "http://127.0.0.1:8080");
        long couponId = Long.parseLong(opt.getOrDefault("couponId", "1"));
        int threads = Integer.parseInt(opt.getOrDefault("threads", "300"));
        int users = Integer.parseInt(opt.getOrDefault("users", "3000"));
        int stock = Integer.parseInt(opt.getOrDefault("stock", "1000"));
        int rounds = Integer.parseInt(opt.getOrDefault("rounds", "3"));
        String[] paths = opt.getOrDefault("paths", NAIVE_PATH + "," + REDIS_PATH + "," + ASYNC_PATH).split(",");

        HttpClient client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build();

        for (int round = 1; round <= rounds; round++) {
            int seq = 0;
            for (String path : paths) {
                reset(client, host, couponId, stock);
                // Use a different user id range per round/path so unique-key leftovers from the previous round do not interfere
                long userBase = 8_000_000L + round * 100_000L + (long) seq * 20_000L;
                runRound(client, host + path.trim(), couponId, threads, users, userBase, stock, round, path.trim());
                seq++;
                Thread.sleep(1500);   // wait for async batch flush before resetting for the next path
            }
        }
    }

    private static void reset(HttpClient client, String host, long couponId, int stock) throws Exception {
        String url = host + "/api/admin/coupon/reset?couponId=" + couponId + "&stock=" + stock;
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .POST(HttpRequest.BodyPublishers.noBody())
                .build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        System.out.println("reset -> " + resp.statusCode() + " " + resp.body());
    }

    private static void runRound(HttpClient client, String url, long couponId, int threads, int users,
                                 long userBase, int stock, int round, String path) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(users);

        Map<String, AtomicInteger> bizCodes = new ConcurrentHashMap<>();
        AtomicInteger netError = new AtomicInteger();
        AtomicInteger http5xx = new AtomicInteger();
        long[] latencies = new long[users];
        AtomicInteger idx = new AtomicInteger();

        for (int i = 0; i < users; i++) {
            final long userId = userBase + i;
            pool.submit(() -> {
                try {
                    start.await();
                    String body = "{\"userId\":" + userId + ",\"couponId\":" + couponId + "}";
                    HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                            .timeout(Duration.ofSeconds(60))
                            .header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                            .build();
                    long t = System.nanoTime();
                    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
                    long cost = (System.nanoTime() - t) / 1_000_000L;
                    latencies[idx.getAndIncrement()] = cost;
                    if (resp.statusCode() >= 500) {
                        http5xx.incrementAndGet();
                    }
                    String code = extractCode(resp.body());
                    bizCodes.computeIfAbsent(code, k -> new AtomicInteger()).incrementAndGet();
                } catch (Exception e) {
                    netError.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        long t0 = System.nanoTime();
        start.countDown();
        boolean finished = done.await(180, TimeUnit.SECONDS);
        long wall = (System.nanoTime() - t0) / 1_000_000L;
        pool.shutdownNow();

        long[] arr = Arrays.copyOf(latencies, idx.get());
        Arrays.sort(arr);
        System.out.println("========== round " + round + " | " + path + " ==========");
        System.out.println("users=" + users + " threads=" + threads + " stock=" + stock
                + " finished=" + finished + " wall=" + wall + "ms"
                + " tps=" + (arr.length * 1000L / Math.max(wall, 1)));
        System.out.println("biz code : " + new TreeMap<>(toStringMap(bizCodes))
                + "  http5xx=" + http5xx.get() + " netError=" + netError.get());
        System.out.println(String.format("P50=%dms P90=%dms P95=%dms P99=%dms P999=%dms MAX=%dms",
                pct(arr, 50), pct(arr, 90), pct(arr, 95), pct(arr, 99), pct(arr, 99.9),
                arr.length == 0 ? 0 : arr[arr.length - 1]));
        System.out.println();
    }

    private static long pct(long[] sorted, double p) {
        if (sorted.length == 0) {
            return 0;
        }
        int i = (int) Math.ceil(p / 100.0 * sorted.length) - 1;
        return sorted[Math.max(0, Math.min(i, sorted.length - 1))];
    }

    private static Map<String, Integer> toStringMap(Map<?, AtomicInteger> src) {
        Map<String, Integer> out = new HashMap<>();
        for (Map.Entry<?, AtomicInteger> e : src.entrySet()) {
            out.put(String.valueOf(e.getKey()), e.getValue().get());
        }
        return out;
    }

    private static String extractCode(String body) {
        if (body == null) {
            return "null";
        }
        int idx = body.indexOf("\"code\"");
        if (idx < 0) {
            return "unknown";
        }
        int colon = body.indexOf(':', idx);
        if (colon < 0) {
            return "unknown";
        }
        int end = colon + 1;
        while (end < body.length() && (body.charAt(end) == ' ' || body.charAt(end) == '\t')) {
            end++;
        }
        int stop = end;
        while (stop < body.length() && (Character.isDigit(body.charAt(stop)) || body.charAt(stop) == '-')) {
            stop++;
        }
        return stop > end ? body.substring(end, stop) : "unknown";
    }

    private static Map<String, String> parse(String[] args) {
        Map<String, String> opt = new HashMap<>();
        for (int i = 0; i < args.length; i++) {
            String arg = args[i];
            if (!arg.startsWith("--")) {
                continue;
            }
            int eq = arg.indexOf('=');
            if (eq > 0) {
                opt.put(arg.substring(2, eq), arg.substring(eq + 1));
            } else if (i + 1 < args.length && !args[i + 1].startsWith("--")) {
                opt.put(arg.substring(2), args[++i]);
            } else {
                opt.put(arg.substring(2), "true");
            }
        }
        return opt;
    }
}
