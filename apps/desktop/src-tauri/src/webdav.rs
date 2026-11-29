use reqwest::{redirect::Policy, Client, Method, Url};
use serde::Serialize;
use std::time::Duration;

const LIMIT: usize = 8 * 1024 * 1024;
const FILE: &str = "morebit-ledger-v1.json";

fn directory(server: &str) -> Result<Url, String> {
    let url = Url::parse(server).map_err(|_| "WebDAV 地址无效")?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if (url.scheme() != "https" && !(url.scheme() == "http" && local))
        || !url.username().is_empty() || url.password().is_some() || url.query().is_some()
        || url.fragment().is_some() || !url.path().ends_with('/')
    { return Err("请填写 WebDAV 的 HTTPS 文件夹地址".into()); }
    Ok(url)
}
#[cfg(desktop)]
fn credential(server: &str, account: &str) -> Result<keyring::Entry, String> {
    directory(server)?;
    if account.trim().is_empty() || account.contains([':', '\r', '\n']) { return Err("WebDAV 用户名无效".into()); }
    keyring::Entry::new("app.morebit.webdav", &format!("{server}\n{account}"))
        .map_err(|_| "系统凭据库不可用，请取消记住密码后重试".into())
}

#[tauri::command]
#[cfg(desktop)]
pub fn webdav_password(server: String, account: String, password: Option<String>) -> Result<(), String> {
    let entry = credential(&server, &account)?;
    if let Some(password) = password {
        if password.is_empty() { return Err("授权密码不能为空".into()); }
        entry.set_password(&password).map_err(|_| "授权密码无法保存到系统凭据库".into())
    } else {
        // Deleting an already absent credential is a successful disconnect.
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("系统凭据暂时无法移除，请重试".into()),
        }
    }
}

#[tauri::command]
#[cfg(mobile)]
pub fn webdav_password(server: String, account: String, password: Option<String>) -> Result<(), String> {
    let _ = (server, account, password);
    Err(String::from("移动端请在设置中选择是否记住授权密码"))
}

#[derive(Serialize)]
pub struct DavResponse { status: u16, body: String, etag: Option<String> }

#[tauri::command]
pub async fn webdav_request(server: String, account: String, password: Option<String>, method: String, body: Option<String>, etag: Option<String>, create: bool) -> Result<DavResponse, String> {
    let url = directory(&server)?.join(FILE).map_err(|_| "WebDAV 路径无效")?;
    if account.trim().is_empty() || account.contains([':', '\r', '\n']) { return Err("WebDAV 用户名无效".into()); }
    let password = match password {
        Some(value) if !value.is_empty() => value,
        #[cfg(desktop)]
        _ => credential(&server, &account)?.get_password().map_err(|_| "请输入授权密码以继续同步")?,
        #[cfg(mobile)]
        _ => return Err("请输入授权密码以继续同步".into()),
    };
    let verb = match method.as_str() { "GET" => Method::GET, "PUT" => Method::PUT, _ => return Err("不支持的 WebDAV 操作".into()) };
    let builder = Client::builder().redirect(Policy::none()).timeout(Duration::from_secs(20));
    // Android's platform verifier needs JVM setup; use Mozilla roots with full TLS verification.
    #[cfg(target_os = "android")]
    let builder = builder.tls_certs_only(webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter()
        .map(|cert| reqwest::Certificate::from_der(cert.as_ref()))
        .collect::<Result<Vec<_>, _>>().map_err(|_| "HTTPS 证书库无法加载")?);
    let client = builder
        .build().map_err(|_| "WebDAV 网络组件无法启动")?;
    let mut request = client.request(verb.clone(), url).basic_auth(account, Some(password)).header("Accept", "application/json").header("Cache-Control", "no-cache");
    if verb == Method::PUT {
        let data = body.ok_or("缺少上传内容")?;
        if data.len() > LIMIT { return Err("账本超过同步大小限制，更改已保存在本机".into()); }
        request = request.header("Content-Type", "application/json; charset=utf-8").body(data);
        if create { request = request.header("If-None-Match", "*"); }
        else {
            let tag = etag.ok_or("缺少云端文件版本，未上传")?;
            if !tag.starts_with('"') || !tag.ends_with('"') || tag.len() < 3 || tag.contains(['\r', '\n']) { return Err("云端文件版本无效，未上传".into()); }
            request = request.header("If-Match", tag);
        }
    }
    let mut response = request.send().await.map_err(|_| "WebDAV 连接失败，请检查网络、地址或证书；更改已保存在本机")?;
    if response.content_length().is_some_and(|length| length > LIMIT as u64) { return Err("云端账本过大，未改动本机数据".into()); }
    let status = response.status().as_u16();
    let etag = response.headers().get("etag").and_then(|value| value.to_str().ok()).map(str::to_owned);
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "WebDAV 连接失败，更改已保存在本机")? {
        if bytes.len() + chunk.len() > LIMIT { return Err("云端账本过大，未改动本机数据".into()); }
        bytes.extend_from_slice(&chunk);
    }
    let body = String::from_utf8(bytes).map_err(|_| "WebDAV 文件编码无效")?;
    Ok(DavResponse { status, body, etag })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{io::{Read, Write}, net::TcpListener, thread};
    #[test]
    fn rejects_unsafe_or_ambiguous_addresses() {
        for address in ["http://example.com/dav/", "https://user:secret@example.com/", "file:///tmp/", "https://example.com/?token=private", "https://example.com/dav"] { assert!(directory(address).is_err()); }
        assert!(directory("https://example.com/dav/").is_ok());
    }
    #[test]
    fn native_request_preserves_conditional_write_and_does_not_follow_redirects() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let server = format!("http://{}/dav/", listener.local_addr().unwrap());
        let handler = thread::spawn(move || {
            for expected in ["GET", "PUT"] {
                let (mut stream, _) = listener.accept().unwrap();
                stream.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
                let mut bytes = [0; 8192];
                let size = stream.read(&mut bytes).unwrap();
                let request = String::from_utf8_lossy(&bytes[..size]).to_lowercase();
                assert!(request.starts_with(&format!("{} /dav/{FILE}", expected.to_lowercase())));
                assert!(request.contains("authorization: basic "));
                if expected == "PUT" {
                    assert!(request.contains("if-match: \"version-1\""));
                    stream.write_all(b"HTTP/1.1 412 Precondition Failed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
                } else { stream.write_all(b"HTTP/1.1 302 Found\r\nLocation: https://example.invalid/\r\nContent-Length: 0\r\nETag: \"version-1\"\r\nConnection: close\r\n\r\n").unwrap(); }
            }
        });
        tauri::async_runtime::block_on(async {
            for (method, expected) in [("GET", 302), ("PUT", 412)] {
                let result = webdav_request(server.clone(), "test".into(), Some("test-only".into()), method.into(), Some("{}".into()), Some("\"version-1\"".into()), false).await.unwrap();
                assert_eq!(result.status, expected);
            }
        });
        handler.join().unwrap();
    }
}
