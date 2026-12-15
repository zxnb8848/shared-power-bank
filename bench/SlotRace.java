import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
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
 * Slot race load test: N threads try to borrow the same slot of the same cabinet at once.
 * Expect exactly 1 success and N-1 failures (409), and no duplicate slot rows in rent_order.
 *
 * java bench/SlotRace.java --cabinet=C001 --slot=0 --threads=200
 */
public class SlotRace {

    public static void main(String[] args) throws Exception {
        Map<String, String> opt = parse(args);
        String url = opt.getOrDefault("url", "http://127.0.0.1:8080/api/rent/borrow");
        String cabinetNo = opt.getOrDefault("cabinet", "C001");
        int slotNo = Integer.parseInt(opt.getOrDefault("slot", "0"));
        int threads = Integer.parseInt(opt.getOrDefault("threads", "200"));
        long userBase = Long.parseLong(opt.getOrDefault("userBase", "900000"));
        int rounds = Integer.parseInt(opt.getOrDefault("rounds", "1"));

        HttpClient client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build();

        for (int round = 1; round <= rounds; round++) {
            runRound(client, url, cabinetNo, slotNo, threads, userBase + (long) round * 100000, round);
        }
    }

    private static void runRound(HttpClient client, String url, String cabinetNo, int slotNo,
                                 int threads, long userBase, int round) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch start = new CountDownLatch(1);
        CountDownLatch done = new CountDownLatch(threads);

        Map<Integer, AtomicInteger> status = new ConcurrentHashMap<>();
        Map<String, AtomicInteger> bizCodes = new ConcurrentHashMap<>();
        AtomicInteger okCount = new AtomicInteger();
        AtomicInteger errorCount = new AtomicInteger();
        List<String> samples = Collections.synchronizedList(new ArrayList<>());

        for (int i = 0; i < threads; i++) {
            final long userId = userBase + i;
            pool.submit(() -> {
                ready.countDown();
                try {
                    start.await();
                    String body = "{\"userId\":" + userId + ",\"cabinetNo\":\"" + cabinetNo
                            + "\",\"slotNo\":" + slotNo + "}";
                    HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                            .timeout(Duration.ofSeconds(30))
                            .header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
                            .build();
                    HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
                    status.computeIfAbsent(resp.statusCode(), k -> new AtomicInteger()).incrementAndGet();
                    String respBody = resp.body() == null ? "" : resp.body();
                    String code = extractCode(respBody);
                    bizCodes.computeIfAbsent(code, k -> new AtomicInteger()).incrementAndGet();
                    if ("0".equals(code)) {
                        okCount.incrementAndGet();
                        if (samples.size() < 2) {
                            samples.add(respBody.length() > 160 ? respBody.substring(0, 160) : respBody);
                        }
                    } else if (samples.size() < 2) {
                        samples.add(respBody.length() > 160 ? respBody.substring(0, 160) : respBody);
                    }
                } catch (Exception e) {
                    errorCount.incrementAndGet();
                } finally {
                    done.countDown();
                }
            });
        }

        ready.await();
        long t0 = System.nanoTime();
        start.countDown();
        boolean finished = done.await(120, TimeUnit.SECONDS);
        long costMs = (System.nanoTime() - t0) / 1_000_000L;
        pool.shutdownNow();

        System.out.println("========== round " + round + " ==========");
        System.out.println("threads=" + threads + " cabinet=" + cabinetNo + " slot=" + slotNo
                + " finished=" + finished + " wall=" + costMs + "ms");
        System.out.println("HTTP status : " + new TreeMap<>(toStringMap(status)));
        System.out.println("biz code    : " + new TreeMap<>(toStringMap(bizCodes)));
        System.out.println("SUCCESS     : " + okCount.get());
        System.out.println("NET ERROR   : " + errorCount.get());
        System.out.println("samples     : " + samples);
        System.out.println();
    }

    private static Map<String, Integer> toStringMap(Map<?, AtomicInteger> src) {
        Map<String, Integer> out = new HashMap<>();
        for (Map.Entry<?, AtomicInteger> e : src.entrySet()) {
            out.put(String.valueOf(e.getKey()), e.getValue().get());
        }
        return out;
    }

    private static String extractCode(String body) {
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
