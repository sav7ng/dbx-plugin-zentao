package plugin

import (
	"context"
	"crypto/tls"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sav7ng/dbx-plugin-zentao/backend/internal/zentao"
)

func detectEndpoint(lifecycle lifecycleParams) (map[string]any, *zentao.APIError) {
	host := strings.TrimSpace(lifecycle.Runtime.Host)
	if host == "" {
		host = strings.TrimSpace(lifecycle.Connection.Host)
	}
	port := lifecycle.Runtime.Port
	if port <= 0 {
		port = lifecycle.Connection.Port
	}
	if host == "" {
		return map[string]any{"success": false, "message": "请先填写主机地址"}, nil
	}

	cfg := lifecycle.Connection.ExternalConfig
	configuredScheme := strings.ToLower(strings.TrimSpace(strVal(cfg["scheme"], "https")))
	configuredPath := strVal(cfg["context_path"], "/")
	insecureTLS := boolVal(cfg["skip_tls_verify"])

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	schemes := unique([]string{configuredScheme, "https", "http"})
	paths := unique([]string{configuredPath, "/", "/zentao"})
	tried := make([]string, 0, 6)

	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: insecureTLS}, //nolint:gosec
	}

	for _, scheme := range schemes {
		if scheme != "http" && scheme != "https" {
			continue
		}
		for _, p := range paths {
			baseURL, err := zentao.BuildBaseURL(scheme, host, port, p)
			if err != nil {
				continue
			}
			parsedBase, parseErr := url.Parse(baseURL)
			if parseErr != nil {
				continue
			}
			httpClient := &http.Client{
				Timeout:   4 * time.Second,
				Transport: transport,
				CheckRedirect: func(req *http.Request, via []*http.Request) error {
					if len(via) >= 10 {
						return fmt.Errorf("stopped after %d redirects", len(via))
					}
					if !strings.EqualFold(req.URL.Scheme, parsedBase.Scheme) ||
						!strings.EqualFold(req.URL.Hostname(), parsedBase.Hostname()) ||
						urlEffectivePort(req.URL) != urlEffectivePort(parsedBase) {
						req.Header.Del("Token")
						req.Header.Del("Authorization")
						req.Header.Del("Cookie")
						return fmt.Errorf("refusing cross-origin redirect")
					}
					return nil
				},
			}
			tried = append(tried, baseURL)
			hasRest, hasPage, reachable := probeZenTao(ctx, httpClient, baseURL)
			if hasRest || hasPage {
				contextLabel := zentao.ContextPathLabel(baseURL)
				detail := "REST v1"
				if hasRest && hasPage {
					detail = "REST v1 + 内置 JSON"
				} else if hasPage {
					detail = "内置 JSON"
				}
				return map[string]any{
					"success": true,
					"message": "已识别禅道实例：" + baseURL + "（" + detail + "）",
					"fieldValues": map[string]any{
						"scheme":       scheme,
						"context_path": contextLabel,
					},
					"baseUrl": baseURL,
				}, nil
			}
			if !reachable {
				break
			}
			if ctx.Err() != nil {
				break
			}
		}
	}

	return map[string]any{
		"success": false,
		"message": "未能在指定地址探测到禅道接口（请确认协议、端口及子路径）",
		"tried":   tried,
	}, nil
}

func probeZenTao(ctx context.Context, client *http.Client, baseURL string) (hasRest, hasPage, reachable bool) {
	// 1. Probe built-in JSON getSessionID (returns zentaosid JSON envelope).
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/index.php?m=api&f=getSessionID&t=json", nil)
	if err == nil {
		if resp, doErr := client.Do(req); doErr == nil {
			reachable = true
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
			_ = resp.Body.Close()
			text := string(body)
			if resp.StatusCode == http.StatusOK && (strings.Contains(text, "zentaosid") || strings.Contains(text, "sessionID")) {
				hasPage = true
			}
		}
	}

	// 2. Probe REST v1 endpoint (POST /tokens with empty JSON usually returns 400 JSON {"error":...}).
	req2, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/api.php/v1/tokens", strings.NewReader("{}"))
	if err == nil {
		req2.Header.Set("Content-Type", "application/json")
		if resp, doErr := client.Do(req2); doErr == nil {
			reachable = true
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
			_ = resp.Body.Close()
			ct := strings.ToLower(resp.Header.Get("Content-Type"))
			text := strings.ToLower(string(body))
			if strings.Contains(ct, "json") && (resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnauthorized) &&
				(strings.Contains(text, "token") || strings.Contains(text, "error") || strings.Contains(text, "account")) {
				hasRest = true
			}
		}
	}

	return hasRest, hasPage, reachable
}

func urlEffectivePort(u *url.URL) string {
	if p := u.Port(); p != "" {
		return p
	}
	if strings.EqualFold(u.Scheme, "https") {
		return "443"
	}
	if strings.EqualFold(u.Scheme, "http") {
		return "80"
	}
	return ""
}

func unique(items []string) []string {
	seen := map[string]bool{}
	out := make([]string, 0, len(items))
	for _, it := range items {
		k := strings.TrimSpace(it)
		if k == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, k)
	}
	return out
}
