use reqwest::{redirect::Policy, Client};
use std::time::Duration;

fn quote_url(resource: &str, code: &str) -> Result<String, String> {
    let fund_code = code.len() == 6 && code.bytes().all(|byte| byte.is_ascii_digit());
    match resource {
        "fund" | "fund-info" | "fund-history" if fund_code => {
            let endpoint = match resource {
                "fund" => "FundMNFInfo?FCODES=",
                "fund-info" => "FundMNDetailInformation?FCODE=",
                // Money funds publish weekend income ahead; history holds the row for today.
                _ => "FundMNHisNetList?IsShareNet=true&pageIndex=1&pagesize=20&FCODE=",
            };
            Ok(format!("https://fundmobapi.eastmoney.com/FundMNewApi/{endpoint}{code}&deviceid=Wap&plat=Wap&product=EFund&version=2.0.0"))
        }
        "stock" if code.len() == 8 && (code.starts_with("sh") || code.starts_with("sz")) && code.as_bytes()[2..].iter().all(u8::is_ascii_digit) => {
            Ok(format!("https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,,,2,qfq"))
        }
        _ => Err("不支持的行情类型或代码".into()),
    }
}

#[tauri::command]
pub async fn market_request(resource: String, code: String) -> Result<String, String> {
    let url = quote_url(&resource, &code)?;
    let builder = Client::builder().redirect(Policy::none()).timeout(Duration::from_secs(12));
    #[cfg(target_os = "android")]
    let builder = builder.tls_certs_only(webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter()
        .map(|cert| reqwest::Certificate::from_der(cert.as_ref()))
        .collect::<Result<Vec<_>, _>>().map_err(|_| "HTTPS 证书库无法加载")?);
    let client = builder.build().map_err(|_| "行情网络组件无法启动")?;
    let mut response = client.get(url).header("Accept", "application/json")
        .send().await.map_err(|_| "行情连接失败，请稍后重试")?;
    if !response.status().is_success() { return Err("行情服务暂不可用".into()); }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "行情下载中断")? {
        if bytes.len() + chunk.len() > 256 * 1024 { return Err("行情响应过大".into()); }
        bytes.extend_from_slice(&chunk);
    }
    String::from_utf8(bytes).map_err(|_| "行情编码异常".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "contacts public quote providers"]
    fn public_quote_services_respond() {
        tauri::async_runtime::block_on(async {
            for resource in ["fund", "fund-info"] {
                let body = market_request(resource.into(), "000693".into()).await.unwrap();
                assert!(body.contains("\"Success\":true") && body.contains("\"FCODE\":\"000693\""), "fund service returned no usable data");
            }
            let body = market_request("fund-history".into(), "000693".into()).await.unwrap();
            assert!(body.contains("\"Success\":true") && body.contains("\"FSRQ\""), "fund history returned no usable data");
            let body = market_request("stock".into(), "sh600036".into()).await.unwrap();
            assert!(body.contains("\"code\":0") && body.contains("\"sh600036\""));
        });
    }
    #[test]
    fn restricts_requests_to_public_quote_endpoints() {
        assert!(quote_url("fund", "000693").unwrap().contains("FCODES=000693"));
        let history = quote_url("fund-history", "000693").unwrap();
        assert!(history.contains("FundMNHisNetList?") && history.contains("FCODE=000693&"));
        assert!(quote_url("stock", "sh600036").unwrap().contains("param=sh600036,"));
        for (resource, code) in [("fund", "000693&x=1"), ("fund-info", "../"), ("fund-history", "00069"),("stock", "hk00700"), ("https://example.com", "000693"), ("stock", "sh汉字")] {
            assert!(quote_url(resource, code).is_err());
        }
    }
}
