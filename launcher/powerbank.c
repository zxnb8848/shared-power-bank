/*
 * powerbank.exe - 一键启动器（Windows 桌面小程序，无控制台窗口）
 *
 * 双击后：
 *   1. 检查 MySQL(3306) 与 Redis(6379) 是否已启动，没起则弹窗提示后退出
 *   2. 检查后端 8080，没起则以隐藏窗口执行 mvn -o spring-boot:run，日志写 logs\backend.log
 *   3. 检查前端 5173（Vite 开发服务器），没起则隐藏启动 npm run dev，日志写 logs\frontend.log
 *   4. 等端口就绪后自动用默认浏览器打开 http://localhost:5173/
 *
 * 编译（MSYS2 UCRT64 gcc）：
 *   gcc -O2 -municode -mwindows powerbank.c -o ..\powerbank.exe -lws2_32 -lshell32 -luser32
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <stdio.h>
#include <stdarg.h>
#include <wchar.h>

static wchar_t g_base[MAX_PATH];
static wchar_t g_logs[MAX_PATH];

static void logline(const wchar_t *fmt, ...)
{
    wchar_t path[MAX_PATH];
    swprintf(path, MAX_PATH, L"%ls\\launcher.log", g_logs);
    FILE *f = _wfopen(path, L"a, ccs=UTF-8");
    if (!f) return;
    SYSTEMTIME st;
    GetLocalTime(&st);
    fwprintf(f, L"[%04d-%02d-%02d %02d:%02d:%02d] ", st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);
    va_list ap;
    va_start(ap, fmt);
    vfwprintf(f, fmt, ap);
    va_end(ap);
    fwprintf(f, L"\n");
    fclose(f);
}

static int try_addr(const struct sockaddr *sa, int salen)
{
    SOCKET s = socket(sa->sa_family, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return 0;
    u_long nb = 1;
    ioctlsocket(s, FIONBIO, &nb);
    int ok = 0;
    int r = connect(s, sa, salen);
    if (r == 0) {
        ok = 1;
    } else if (WSAGetLastError() == WSAEWOULDBLOCK) {
        fd_set wf, ef;
        FD_ZERO(&wf);
        FD_ZERO(&ef);
        FD_SET(s, &wf);
        FD_SET(s, &ef);
        struct timeval tv;
        tv.tv_sec = 0;
        tv.tv_usec = 300000;
        if (select(0, NULL, &wf, &ef, &tv) > 0 && FD_ISSET(s, &wf)) {
            int err = 0, len = sizeof(err);
            getsockopt(s, SOL_SOCKET, SO_ERROR, (char *)&err, &len);
            ok = (err == 0);
        }
    }
    closesocket(s);
    return ok;
}

/* 同时探测 IPv4 127.0.0.1 与 IPv6 ::1（Vite 默认只监听 ::1） */
static int port_open(int port)
{
    struct sockaddr_in a4;
    ZeroMemory(&a4, sizeof(a4));
    a4.sin_family = AF_INET;
    a4.sin_port = htons((u_short)port);
    a4.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (try_addr((struct sockaddr *)&a4, sizeof(a4))) return 1;

    struct sockaddr_in6 a6;
    ZeroMemory(&a6, sizeof(a6));
    a6.sin6_family = AF_INET6;
    a6.sin6_port = htons((u_short)port);
    a6.sin6_addr = in6addr_loopback;
    return try_addr((struct sockaddr *)&a6, sizeof(a6));
}

/* 后台隐藏执行一条 cmd 命令；wait_ms > 0 时同步等待 */
static BOOL run_hidden(const wchar_t *cmdline, const wchar_t *cwd, DWORD wait_ms)
{
    STARTUPINFOW si;
    ZeroMemory(&si, sizeof(si));
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;

    PROCESS_INFORMATION pi;
    ZeroMemory(&pi, sizeof(pi));

    wchar_t buf[4096];
    wcsncpy(buf, cmdline, 4095);
    buf[4095] = 0;

    if (!CreateProcessW(NULL, buf, NULL, NULL, FALSE, CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP, NULL, cwd, &si, &pi))
        return FALSE;

    if (wait_ms > 0) {
        WaitForSingleObject(pi.hProcess, wait_ms);
    }
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return TRUE;
}

static BOOL wait_port(int port, int timeout_ms)
{
    int waited = 0;
    while (waited < timeout_ms) {
        if (port_open(port)) return TRUE;
        Sleep(250);
        waited += 250;
    }
    return port_open(port);
}

static BOOL dir_exists(const wchar_t *path)
{
    DWORD a = GetFileAttributesW(path);
    return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, LPWSTR lpCmdLine, int nShow)
{
    (void)hInst; (void)hPrev; (void)lpCmdLine; (void)nShow;

    GetModuleFileNameW(NULL, g_base, MAX_PATH);
    wchar_t *slash = wcsrchr(g_base, L'\\');
    if (slash) *slash = 0;
    swprintf(g_logs, MAX_PATH, L"%ls\\logs", g_base);
    CreateDirectoryW(g_logs, NULL);

    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        MessageBoxW(NULL, L"网络组件初始化失败。", L"共享充电宝服务", MB_ICONERROR);
        return 1;
    }

    logline(L"launcher start, base=%ls", g_base);

    if (!port_open(3306) || !port_open(6379)) {
        logline(L"mysql(3306)=%d redis(6379)=%d", port_open(3306), port_open(6379));
        MessageBoxW(NULL,
            L"未检测到本机 MySQL（3306）或 Redis（6379）。\n请先启动 MySQL 和 Redis，再双击 powerbank.exe。",
            L"共享充电宝服务", MB_ICONWARNING);
        WSACleanup();
        return 1;
    }

    wchar_t cmd[4096];
    int started_backend = 0;
    int started_frontend = 0;

    /* 后端 8080 */
    if (port_open(8080)) {
        logline(L"backend 8080 already running");
    } else {
        swprintf(cmd, 4096,
            L"cmd.exe /s /c \"mvn -o -q spring-boot:run \"-Dspring-boot.run.jvmArguments=-Dfile.encoding=UTF-8\" > \"%ls\\backend.log\" 2>&1\"",
            g_logs);
        if (run_hidden(cmd, g_base, 0)) {
            started_backend = 1;
            logline(L"backend spawned");
        } else {
            logline(L"backend spawn failed, err=%lu", GetLastError());
        }
    }

    /* 前端 5173（Vite 开发服务器） */
    if (port_open(5173)) {
        logline(L"frontend 5173 already running");
    } else {
        wchar_t web[MAX_PATH];
        swprintf(web, MAX_PATH, L"%ls\\frontend", g_base);
        if (!dir_exists(web)) {
            MessageBoxW(NULL, L"未找到 frontend 目录，请确认 powerbank.exe 放在项目根目录。",
                        L"共享充电宝服务", MB_ICONERROR);
            WSACleanup();
            return 1;
        }
        wchar_t mods[MAX_PATH];
        swprintf(mods, MAX_PATH, L"%ls\\node_modules", web);
        if (!dir_exists(mods)) {
            swprintf(cmd, 4096,
                L"cmd.exe /s /c \"cd /d \"%ls\" && npm install > \"%ls\\frontend-install.log\" 2>&1\"",
                web, g_logs);
            logline(L"frontend deps missing, npm install ...");
            run_hidden(cmd, web, 300000);
        }
        swprintf(cmd, 4096,
            L"cmd.exe /s /c \"npm run dev > \"%ls\\frontend.log\" 2>&1\"", g_logs);
        if (run_hidden(cmd, web, 0)) {
            started_frontend = 1;
            logline(L"frontend spawned");
        } else {
            logline(L"frontend spawn failed, err=%lu", GetLastError());
        }
    }

    if (started_backend && !wait_port(8080, 90000)) {
        logline(L"backend not ready after 90s");
        MessageBoxW(NULL,
            L"后端在 90 秒内没有启动成功。\n请查看 logs\\backend.log（常见原因：MySQL/Redis 未启动、8080 被占用）。",
            L"共享充电宝服务", MB_ICONERROR);
        WSACleanup();
        return 1;
    }
    if (started_frontend && !wait_port(5173, 45000)) {
        logline(L"frontend not ready after 45s");
        MessageBoxW(NULL,
            L"前端开发服务器在 45 秒内没有启动成功。\n请查看 logs\\frontend.log（常见原因：Node.js 未安装、5173 被占用）。",
            L"共享充电宝服务", MB_ICONERROR);
        WSACleanup();
        return 1;
    }

    const wchar_t *url = port_open(5173) ? L"http://localhost:5173/" : L"http://localhost:8080/";
    logline(L"open browser %ls", url);
    ShellExecuteW(NULL, L"open", url, NULL, NULL, SW_SHOWNORMAL);

    WSACleanup();
    return 0;
}
