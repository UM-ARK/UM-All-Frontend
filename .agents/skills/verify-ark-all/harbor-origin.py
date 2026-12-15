"""預設匿名 GET。只有本機可選用獨立測試帳戶，流程止於授權頁。"""
import http.client
import json
import secrets
import subprocess
import sys
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit, unquote

public = subprocess.check_output(
    ["openssl", "rsa", "-pubout"],
    input=subprocess.check_output(["openssl", "genrsa", "2048"], stderr=subprocess.DEVNULL),
    stderr=subprocess.DEVNULL,
).decode()


def login(origin, port, path, cookies):
    # 只連本機，從 Cookie 取回瀏覽器應提交的相對路徑。
    def request(target, form=None, ajax=False):
        conn = http.client.HTTPConnection("127.0.0.1", port or 4200, timeout=12)
        headers = {"Host": urlsplit(origin).netloc, "Accept": "text/html",
                   "Cookie": "; ".join(m.OutputString(attrs=[]) for m in cookies.values())}
        if ajax:
            headers.update({"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"})
        if form:
            headers.update({"Origin": origin, "X-CSRF-Token": csrf,
                            "Content-Type": "application/x-www-form-urlencoded"})
        conn.request("POST" if form else "GET", target, urlencode(form) if form else None, headers)
        response = conn.getresponse()
        for name, value in response.getheaders():
            if name.lower() == "set-cookie":
                cookies.load(value.split(";", 1)[0])
        data = response.read()
        conn.close()
        return response.status, response.getheader("Location"), data

    if request("/login")[0] != 200:
        return False
    csrf = json.loads(request("/session/csrf", ajax=True)[2])["csrf"]
    redirect = unquote(cookies["destination_url"].value)
    password = (sandbox / ".cache/ark_cookie_probe-password").read_text().strip()
    status, _, data = request("/session", dict(login="ark_cookie_probe", password=password), True)
    if status != 200 or "user" not in json.loads(data) or "_t" not in cookies:
        sys.exit("本機測試帳戶登入失敗，停止重試。")
    status, location, _ = request("/login", dict(redirect=redirect, authenticity_token=csrf))
    return status == 302 and location == origin + path and request(path)[0] == 200


def probe(host, port=None):
    production = host == "harbor.umall.one"
    origin = "https://" + host if production else "http://" + host + ":4200"
    conn = (http.client.HTTPSConnection(host, timeout=12) if production else
            http.client.HTTPConnection("127.0.0.1", port or 4200, timeout=12))
    path = "/user-api-key/new?" + urlencode(dict(
        application_name="ARK ALL", client_id=secrets.token_hex(16),
        nonce=secrets.token_hex(16), public_key=public, padding="oaep",
        scopes="read,write,push" if production else "read,write",
        auth_redirect="https://umall.one/auth/discourse" if production else "one.umall://auth/discourse",
    ))
    conn.request("GET", path, headers={"Host": urlsplit(origin).netloc, "Accept": "text/html"})
    response = conn.getresponse()
    dest = urlsplit(urljoin(origin + path, response.getheader("Location", "")))
    cookies = SimpleCookie()
    for name, value in response.getheaders():
        if name.lower() == "set-cookie":
            cookies.load(value)
    conn.close()
    cookie = cookies.get("destination_url")
    valid = bool(cookie and unquote(cookie.value) == path and cookie["path"] == "/"
                 and (not cookie["domain"] or cookie["domain"].lstrip(".") == host)
                 and (production or not cookie["secure"]))
    same = dest.scheme + "://" + dest.netloc == origin and dest.path == "/login"
    print(host, response.status, "same-origin login", same, "destination_url", valid)
    ok = response.status in (302, 303) and same and valid
    if ok and not production and sys.argv[1:] == ["--login"]:
        ok = login(origin, port, path, cookies)
        print(host, "return to authorization", ok)
    return ok


if __name__ == "__main__":
    if sys.argv[1:] == ["--production"]:
        sys.exit(not probe("harbor.umall.one"))
    if sys.argv[1:] not in ([], ["--login"]):
        sys.exit("請選用 --login 或 --production，兩者不可混用。")
    from threading import Thread
    sandbox = Path(__file__).resolve().parents[4] / "harbor-local"
    sys.path.insert(0, str(sandbox / "scripts/sandbox"))
    from lan_proxy import LanProxyServer
    with LanProxyServer(("127.0.0.1", 0), "192.168.1.100") as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            results = [probe("localhost"), probe("10.0.2.2"), probe(server.lan_ip, server.server_port)]
        finally:
            server.shutdown()
    sys.exit(not all(results))
