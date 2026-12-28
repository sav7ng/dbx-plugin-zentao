package zentao

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"strings"
	"sync"
)

const maxResponseBytes = 8 * 1024 * 1024

var reJSAlert = regexp.MustCompile(`(?is)\balert\s*\(\s*['"]([^'"]+)['"]\s*\)`)

// Client encapsulates ZenTao's dual API surface:
//  1. RESTful API v1 (/api.php/v1/*) authenticated via Token header.
//  2. Built-in JSON Page API (/index.php?m=...&f=...&t=json) authenticated via zentaosid cookie.
type Client struct {
	cfg        EndpointConfig
	httpClient *http.Client
	pageClient *http.Client

	authMu sync.Mutex
	token  string
	restOK bool
	restErr string

	pageMu          sync.Mutex
	pageReady       bool
	pageOK          bool
	pageErr         string
	pageSessionName string
	pageSessionID   string
}

func NewClient(cfg EndpointConfig) (*Client, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: cfg.InsecureTLS}, //nolint:gosec // explicit user config for self-signed certs
	}
	return &Client{
		cfg: cfg,
		httpClient: &http.Client{
			Timeout:   cfg.Timeout,
			Transport: transport,
		},
		pageClient: &http.Client{
			Timeout:   cfg.Timeout,
			Transport: transport,
			Jar:       jar,
		},
	}, nil
}

func (c *Client) BaseURL() string {
	return c.cfg.BaseURL
}

func (c *Client) Config() EndpointConfig {
	return c.cfg
}

// ChannelStatus returns the current health snapshot of both API channels.
func (c *Client) StatusSnapshot(profile *UserProfile) ChannelStatus {
	c.authMu.Lock()
	restOK, restErr := c.restOK, c.restErr
	c.authMu.Unlock()

	c.pageMu.Lock()
	pageOK, pageErr := c.pageOK, c.pageErr
	c.pageMu.Unlock()

	return ChannelStatus{
		BaseURL:          c.cfg.BaseURL,
		RestAPIAvailable: restOK,
		RestAPIError:     restErr,
		PageAPIAvailable: pageOK,
		PageAPIError:     pageErr,
		Profile:          profile,
	}
}

// RestRequest executes a JSON request against /api.php/v1/<path>, refreshing the
// token once automatically on HTTP 401.
func (c *Client) RestRequest(ctx context.Context, method, path string, body any) ([]byte, *APIError) {
	data, apiErr := c.restRequestOnce(ctx, method, path, body, true)
	if apiErr != nil && apiErr.Status == http.StatusUnauthorized {
		c.InvalidateToken()
		return c.restRequestOnce(ctx, method, path, body, false)
	}
	return data, apiErr
}

// RestRequestWithFallback tries the primary route and falls back to an alternate
// route on HTTP 404 (works around ZenTao 20.4 doc singular/plural quirks such as
// PUT/DELETE /product/:id vs /products/:id).
func (c *Client) RestRequestWithFallback(ctx context.Context, method, primaryPath, fallbackPath string, body any) ([]byte, *APIError) {
	data, apiErr := c.RestRequest(ctx, method, primaryPath, body)
	if apiErr != nil && apiErr.Status == http.StatusNotFound && fallbackPath != "" && fallbackPath != primaryPath {
		return c.RestRequest(ctx, method, fallbackPath, body)
	}
	return data, apiErr
}

func (c *Client) restRequestOnce(ctx context.Context, method, path string, body any, allowAuth bool) ([]byte, *APIError) {
	var token string
	if allowAuth || c.token == "" {
		var err *APIError
		token, err = c.EnsureToken(ctx)
		if err != nil {
			return nil, err
		}
	} else {
		c.authMu.Lock()
		token = c.token
		c.authMu.Unlock()
	}

	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	endpoint := c.cfg.BaseURL + "/api.php/v1" + path

	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, NewErrorWithDetail(ErrInvalidParams, "序列化请求体失败", err.Error())
		}
		reader = bytes.NewReader(encoded)
	}

	req, err := http.NewRequestWithContext(ctx, method, endpoint, reader)
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "创建 REST 请求失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Token", token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "请求禅道 REST API 失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "读取禅道 REST 响应失败", err.Error())
	}

	if resp.StatusCode >= 400 {
		msg := extractRestError(respBody)
		apiErr := NewErrorWithDetail(ErrUpstream, "禅道 REST API 返回错误", Redact(msg, c.cfg.Secrets()...))
		apiErr.Status = resp.StatusCode
		if resp.StatusCode == http.StatusUnauthorized {
			apiErr.Code = ErrAuth
		}
		return nil, apiErr
	}
	return respBody, nil
}

// QueryParam preserves exact positional ordering for ZenTao 20.4 GET routers
// (requestType=GET binds arguments by query parameter position, not key name).
type QueryParam struct {
	Key   string
	Value string
}

// EncodeOrderedQuery encodes query parameters in the exact slice order provided.
func EncodeOrderedQuery(params ...QueryParam) string {
	var b strings.Builder
	for _, p := range params {
		if strings.TrimSpace(p.Key) == "" {
			continue
		}
		if b.Len() > 0 {
			b.WriteByte('&')
		}
		b.WriteString(url.QueryEscape(p.Key))
		b.WriteByte('=')
		b.WriteString(url.QueryEscape(p.Value))
	}
	return b.String()
}

// PageGet executes a GET request to ZenTao built-in JSON endpoint
// /index.php?m=<module>&f=<fn>&<ordered-params>&t=json, decoding the double-encoded data envelope.
func (c *Client) PageGet(ctx context.Context, module, fn string, params []QueryParam) (json.RawMessage, *APIError) {
	data, apiErr := c.pageCallOnce(ctx, http.MethodGet, module, fn, params, nil)
	if apiErr != nil && apiErr.Code == ErrAuth {
		c.InvalidatePageSession()
		return c.pageCallOnce(ctx, http.MethodGet, module, fn, params, nil)
	}
	return data, apiErr
}

// PagePost executes a form-encoded POST to ZenTao built-in JSON endpoint.
func (c *Client) PagePost(ctx context.Context, module, fn string, params []QueryParam, form url.Values) (json.RawMessage, *APIError) {
	data, apiErr := c.pageCallOnce(ctx, http.MethodPost, module, fn, params, form)
	if apiErr != nil && apiErr.Code == ErrAuth {
		c.InvalidatePageSession()
		return c.pageCallOnce(ctx, http.MethodPost, module, fn, params, form)
	}
	return data, apiErr
}

func (c *Client) pageCallOnce(ctx context.Context, method, module, fn string, params []QueryParam, form url.Values) (json.RawMessage, *APIError) {
	if err := c.EnsurePageSession(ctx); err != nil {
		return nil, err
	}

	ordered := make([]QueryParam, 0, len(params)+4)
	ordered = append(ordered, QueryParam{Key: "m", Value: module}, QueryParam{Key: "f", Value: fn})
	ordered = append(ordered, params...)
	ordered = append(ordered, QueryParam{Key: "t", Value: "json"})
	if method == http.MethodPost {
		ordered = append(ordered, QueryParam{Key: "onlybody", Value: "yes"})
	}

	c.pageMu.Lock()
	sessName := c.pageSessionName
	sessID := c.pageSessionID
	c.pageMu.Unlock()

	if c.cfg.SessionCookie == "" && sessName != "" && sessID != "" {
		ordered = append(ordered, QueryParam{Key: sessName, Value: sessID})
	}

	endpoint := c.cfg.BaseURL + "/index.php?" + EncodeOrderedQuery(ordered...)
	var bodyReader io.Reader
	if method == http.MethodPost && form != nil {
		bodyReader = strings.NewReader(form.Encode())
	}

	req, err := http.NewRequestWithContext(ctx, method, endpoint, bodyReader)
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "创建内置页面请求失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	if method == http.MethodPost {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("Referer", c.cfg.BaseURL+"/index.php")
	}
	if strings.TrimSpace(c.cfg.SessionCookie) != "" {
		req.Header.Set("Cookie", strings.TrimSpace(c.cfg.SessionCookie))
	} else if sessName != "" && sessID != "" {
		req.Header.Set("Cookie", sessName+"="+sessID+"; vision=rnd")
	}

	resp, err := c.pageClient.Do(req)
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "请求禅道内置 JSON 接口失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, NewErrorWithDetail(ErrUpstream, "读取禅道内置 JSON 响应失败", err.Error())
	}

	// Detect redirect to login HTML or login URL.
	if resp.StatusCode == http.StatusUnauthorized || isLoginRedirectURL(resp.Request) || looksLikeLoginHTML(body) {
		return nil, NewError(ErrAuth, "禅道页面会话已过期")
	}
	if resp.StatusCode >= 400 {
		return nil, NewErrorWithDetail(ErrUpstream, "禅道内置 JSON 接口返回 HTTP 错误", Redact(truncate(string(body), 200), c.cfg.Secrets()...))
	}

	// Track any rotated zentaosid cookie issued by ZenTao.
	if c.cfg.SessionCookie == "" && sessName != "" {
		for _, ck := range resp.Cookies() {
			if ck.Name == sessName && strings.TrimSpace(ck.Value) != "" {
				c.pageMu.Lock()
				c.pageSessionID = strings.TrimSpace(ck.Value)
				c.pageMu.Unlock()
			}
		}
	}

	// If a POST redirected away from the action to a non-login HTML view page (e.g. f=view),
	// treat it as success unless the HTML contains an alert() or permission error.
	if method == http.MethodPost && resp.Request != nil && resp.Request.URL != nil {
		destFn := resp.Request.URL.Query().Get("f")
		trimmedBody := bytes.TrimSpace(body)
		if destFn != "" && !strings.EqualFold(destFn, fn) && bytes.HasPrefix(trimmedBody, []byte("<")) {
			lower := strings.ToLower(string(trimmedBody))
			if !reJSAlert.Match(trimmedBody) &&
				!strings.Contains(string(trimmedBody), "无权") &&
				!strings.Contains(lower, "no priv") &&
				!strings.Contains(lower, "access denied") {
				return json.RawMessage("{}"), nil
			}
		}
	}

	return decodePageEnvelope(body, c.cfg.Secrets())
}

// decodePageEnvelope unwraps ZenTao's built-in JSON envelope:
// {"status": "success", "data": "<JSON string or object>", "md5": "..."}
// or mutation results: {"result": "success"|"fail", "message": ..., "locate": ...}.
func decodePageEnvelope(body []byte, secrets []string) (json.RawMessage, *APIError) {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return json.RawMessage("{}"), nil
	}
	if looksLikeLoginHTML(trimmed) {
		return nil, NewError(ErrAuth, "禅道页面会话已过期，返回登录页")
	}

	// Handle non-login HTML responses returned by ZenTao mutation/action handlers:
	// JS alert errors, permission denials, or parent/location redirect success scripts.
	if trimmed[0] == '<' {
		text := string(trimmed)
		lower := strings.ToLower(text)
		if m := reJSAlert.FindStringSubmatch(text); len(m) > 1 {
			return nil, NewErrorWithDetail(ErrUpstream, "禅道操作失败", Redact(strings.TrimSpace(m[1]), secrets...))
		}
		if strings.Contains(text, "无权") || strings.Contains(lower, "no priv") || strings.Contains(lower, "access denied") {
			return nil, NewError(ErrUpstream, "当前账号没有执行该操作的禅道权限")
		}
		if strings.Contains(lower, "parent.location") || strings.Contains(lower, "location.href") || strings.Contains(lower, "location.reload") {
			return json.RawMessage("{}"), nil
		}
	}

	// Some ZenTao ajax* handlers return plain text or scalar JSON ("success", "fail", 1, 0)
	// instead of an object envelope.
	if trimmed[0] != '{' {
		unquoted := strings.TrimSpace(strings.Trim(string(trimmed), `"`))
		if strings.EqualFold(unquoted, "success") || unquoted == "1" || strings.EqualFold(unquoted, "true") {
			return json.RawMessage("{}"), nil
		}
		if strings.EqualFold(unquoted, "fail") || strings.EqualFold(unquoted, "false") || unquoted == "0" {
			return nil, NewErrorWithDetail(ErrUpstream, "禅道操作失败", Redact(truncate(unquoted, 120), secrets...))
		}
	}

	var env struct {
		Status  string          `json:"status"`
		Result  string          `json:"result"`
		Data    json.RawMessage `json:"data"`
		Reason  string          `json:"reason"`
		Message json.RawMessage `json:"message"`
		Locate  string          `json:"locate"`
	}
	if err := json.Unmarshal(trimmed, &env); err != nil {
		return nil, NewErrorWithDetail(ErrPageAPI, "解析禅道内置 JSON 包裹失败", Redact(truncate(string(trimmed), 180), secrets...))
	}

	// Mutation/action failure envelope.
	if strings.EqualFold(env.Result, "fail") || strings.EqualFold(env.Status, "fail") {
		msg := strings.TrimSpace(env.Reason)
		if msg == "" {
			msg = formatZenTaoMessage(env.Message)
		}
		if msg == "" {
			msg = "禅道拒绝了该操作"
		}
		return nil, NewErrorWithDetail(ErrUpstream, "禅道操作失败", Redact(msg, secrets...))
	}

	// If login redirect was embedded inside a JSON envelope.
	if strings.Contains(env.Locate, "f=login") {
		return nil, NewError(ErrAuth, "禅道页面会话已过期")
	}

	data := bytes.TrimSpace(env.Data)
	if len(data) == 0 || bytes.Equal(data, []byte("null")) {
		// Return full envelope for simple mutation responses like {"result":"success","id":123}.
		return trimmed, nil
	}

	// Double-encoded JSON string: unwrap once.
	if data[0] == '"' {
		var inner string
		if err := json.Unmarshal(data, &inner); err == nil {
			innerTrim := strings.TrimSpace(inner)
			if innerTrim == "" {
				return json.RawMessage("{}"), nil
			}
			if json.Valid([]byte(innerTrim)) {
				unwrapped := json.RawMessage(innerTrim)
				if isJSONLoginPayload(unwrapped) {
					return nil, NewError(ErrAuth, "禅道页面会话未登录或已过期")
				}
				return unwrapped, nil
			}
			return data, nil
		}
	}
	if isJSONLoginPayload(data) {
		return nil, NewError(ErrAuth, "禅道页面会话未登录或已过期")
	}
	return data, nil
}

func isLoginRedirectURL(req *http.Request) bool {
	if req == nil || req.URL == nil {
		return false
	}
	if strings.EqualFold(req.URL.Query().Get("f"), "login") {
		return true
	}
	return strings.Contains(strings.ToLower(req.URL.Path), "user-login")
}

// isJSONLoginPayload detects ZenTao 20.4 redirecting an unauthenticated built-in
// JSON request to m=user&f=login&t=json (returned as HTTP 200 status=success).
func isJSONLoginPayload(data []byte) bool {
	d := bytes.TrimSpace(data)
	if len(d) == 0 || d[0] != '{' {
		return false
	}
	var obj map[string]json.RawMessage
	if err := json.Unmarshal(d, &obj); err != nil {
		return false
	}
	// Never treat actual data responses as login payloads.
	for _, key := range []string{"todos", "tasks", "bugs", "stories", "actions", "sessionID", "unreadMessages", "allMessages"} {
		if _, ok := obj[key]; ok {
			return false
		}
	}
	if _, hasVerifyRand := obj["verifyRand"]; hasVerifyRand {
		return true
	}
	if rawTitle, ok := obj["title"]; ok {
		var title string
		if json.Unmarshal(rawTitle, &title) == nil {
			lower := strings.ToLower(title)
			if strings.Contains(title, "用户登录") || strings.Contains(lower, "user login") {
				return true
			}
		}
	}
	return false
}

func looksLikeLoginHTML(body []byte) bool {
	lower := strings.ToLower(string(bytes.TrimSpace(body)))
	if strings.HasPrefix(lower, "<") || strings.Contains(lower, "<!doctype html") {
		return strings.Contains(lower, "login") || strings.Contains(lower, "user-login") || strings.Contains(lower, "m=user&f=login")
	}
	return false
}

func extractRestError(body []byte) string {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return "空响应"
	}
	var obj struct {
		Error   string          `json:"error"`
		Message json.RawMessage `json:"message"`
		Reason  string          `json:"reason"`
	}
	if err := json.Unmarshal(trimmed, &obj); err == nil {
		if obj.Error != "" {
			return obj.Error
		}
		if obj.Reason != "" {
			return obj.Reason
		}
		if m := formatZenTaoMessage(obj.Message); m != "" {
			return m
		}
	}
	return truncate(string(trimmed), 220)
}

func formatZenTaoMessage(raw json.RawMessage) string {
	d := bytes.TrimSpace(raw)
	if len(d) == 0 || bytes.Equal(d, []byte("null")) {
		return ""
	}
	if d[0] == '"' {
		var s string
		if err := json.Unmarshal(d, &s); err == nil {
			return strings.TrimSpace(s)
		}
	}
	if d[0] == '{' {
		var m map[string]json.RawMessage
		if err := json.Unmarshal(d, &m); err == nil {
			parts := make([]string, 0, len(m))
			for k, v := range m {
				var s string
				if err := json.Unmarshal(v, &s); err == nil && s != "" {
					parts = append(parts, k+": "+s)
					continue
				}
				var arr []string
				if err := json.Unmarshal(v, &arr); err == nil && len(arr) > 0 {
					parts = append(parts, k+": "+strings.Join(arr, ", "))
				}
			}
			return strings.Join(parts, "; ")
		}
	}
	if d[0] == '[' {
		var arr []string
		if err := json.Unmarshal(d, &arr); err == nil {
			return strings.Join(arr, "; ")
		}
	}
	return truncate(string(d), 200)
}
