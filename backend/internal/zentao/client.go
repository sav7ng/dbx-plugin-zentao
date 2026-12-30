package zentao

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
)

const (
	maxResponseBytes = 8 * 1024 * 1024
	maxImageBytes    = 5 * 1024 * 1024
)

var (
	reJSAlert              = regexp.MustCompile(`(?is)\balert\s*\(\s*['"]([^'"]+)['"]\s*\)`)
	reZenTaoImgPlaceholder = regexp.MustCompile(`(?i)^\{(\d+)\.(png|jpe?g|gif|webp|bmp|ico|avif)\}$`)
)

var safeImageMIMETypes = map[string]bool{
	"image/png":                true,
	"image/jpeg":               true,
	"image/gif":                true,
	"image/webp":               true,
	"image/bmp":                true,
	"image/x-icon":             true,
	"image/vnd.microsoft.icon": true,
	"image/avif":               true,
}

// Client encapsulates ZenTao's dual API surface:
//  1. RESTful API v1 (/api.php/v1/*) authenticated via Token header.
//  2. Built-in JSON Page API (/index.php?m=...&f=...&t=json) authenticated via zentaosid cookie.
type Client struct {
	cfg        EndpointConfig
	httpClient *http.Client
	pageClient *http.Client

	authMu   sync.Mutex
	token    string
	tokenGen uint64
	restOK   bool
	restErr  string

	pageMu          sync.Mutex
	pageReady       bool
	pageOK          bool
	pageErr         string
	pageGen         uint64
	pageSessionName string
	pageSessionID   string
}

func NewClient(cfg EndpointConfig) (*Client, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}
	baseParsed, parseErr := url.Parse(cfg.BaseURL)
	if parseErr != nil {
		return nil, parseErr
	}
	transport := &http.Transport{
		TLSClientConfig: &tls.Config{InsecureSkipVerify: cfg.InsecureTLS}, //nolint:gosec // explicit user config for self-signed certs
	}
	checkRedirect := newSameOriginRedirectCheck(baseParsed)
	return &Client{
		cfg: cfg,
		httpClient: &http.Client{
			Timeout:       cfg.Timeout,
			Transport:     transport,
			CheckRedirect: checkRedirect,
		},
		pageClient: &http.Client{
			Timeout:       cfg.Timeout,
			Transport:     transport,
			Jar:           jar,
			CheckRedirect: checkRedirect,
		},
	}, nil
}

func effectivePort(u *url.URL) string {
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

func sameOrigin(a, b *url.URL) bool {
	if a == nil || b == nil {
		return false
	}
	return strings.EqualFold(a.Scheme, b.Scheme) &&
		strings.EqualFold(a.Hostname(), b.Hostname()) &&
		effectivePort(a) == effectivePort(b)
}

func newSameOriginRedirectCheck(base *url.URL) func(*http.Request, []*http.Request) error {
	return func(req *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return fmt.Errorf("stopped after %d redirects", len(via))
		}
		if !sameOrigin(req.URL, base) {
			req.Header.Del("Token")
			req.Header.Del("Authorization")
			req.Header.Del("Cookie")
			return fmt.Errorf("refusing cross-origin redirect to %s://%s", req.URL.Scheme, req.URL.Host)
		}
		return nil
	}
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

func (c *Client) tokenGenSnapshot() uint64 {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	return c.tokenGen
}

func (c *Client) pageGenSnapshot() uint64 {
	c.pageMu.Lock()
	defer c.pageMu.Unlock()
	return c.pageGen
}

func (c *Client) setPageStatus(ok bool, errMsg string) {
	c.pageMu.Lock()
	c.pageOK = ok
	c.pageErr = errMsg
	c.pageMu.Unlock()
}

// RestRequest executes a JSON request against /api.php/v1/<path>, refreshing the
// token once automatically on HTTP 401 or auth expiry error.
func (c *Client) RestRequest(ctx context.Context, method, path string, body any) ([]byte, *APIError) {
	data, usedToken, usedTokenGen, apiErr := c.restRequestOnce(ctx, method, path, body)
	if apiErr != nil && (apiErr.Status == http.StatusUnauthorized || apiErr.Code == ErrAuth) {
		c.InvalidateTokenIfGen(usedTokenGen)
		if usedToken != "" && usedToken == c.currentPageSessionID() {
			c.InvalidatePageSession()
		}
		retryData, _, _, retryErr := c.restRequestOnce(ctx, method, path, body)
		return retryData, retryErr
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

func (c *Client) restRequestOnce(ctx context.Context, method, path string, body any) ([]byte, string, uint64, *APIError) {
	token, err := c.EnsureToken(ctx)
	if err != nil {
		return nil, "", 0, err
	}
	usedTokenGen := c.tokenGenSnapshot()

	if !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	endpoint := c.cfg.BaseURL + "/api.php/v1" + path

	var reader io.Reader
	if body != nil {
		encoded, marshalErr := json.Marshal(body)
		if marshalErr != nil {
			return nil, token, usedTokenGen, NewErrorWithDetail(ErrInvalidParams, "序列化请求体失败", Redact(marshalErr.Error(), c.cfg.Secrets()...))
		}
		reader = bytes.NewReader(encoded)
	}

	req, reqErr := http.NewRequestWithContext(ctx, method, endpoint, reader)
	if reqErr != nil {
		return nil, token, usedTokenGen, NewErrorWithDetail(ErrUpstream, "创建 REST 请求失败", Redact(reqErr.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Token", token)
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, doErr := c.httpClient.Do(req)
	if doErr != nil {
		return nil, token, usedTokenGen, NewErrorWithDetail(ErrUpstream, "请求禅道 REST API 失败", Redact(doErr.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()

	respBody, readErr := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if readErr != nil {
		return nil, token, usedTokenGen, NewErrorWithDetail(ErrUpstream, "读取禅道 REST 响应失败", Redact(readErr.Error(), c.cfg.Secrets()...))
	}

	if resp.StatusCode >= 400 {
		msg := extractRestError(respBody)
		lower := strings.ToLower(msg)
		apiErr := NewErrorWithDetail(ErrUpstream, "禅道 REST API 返回错误", Redact(msg, c.cfg.Secrets()...))
		apiErr.Status = resp.StatusCode
		if resp.StatusCode == http.StatusUnauthorized ||
			strings.Contains(lower, "unauthorized") ||
			strings.Contains(lower, "token expired") ||
			strings.Contains(msg, "登录已超时") ||
			strings.Contains(msg, "重新登入") ||
			strings.Contains(msg, "重新登录") {
			apiErr.Code = ErrAuth
		}
		return nil, token, usedTokenGen, apiErr
	}
	if bytes.HasPrefix(bytes.TrimSpace(respBody), []byte("<")) {
		if looksLikeLoginHTML(respBody) || bytes.Contains(respBody, []byte("theme-default")) {
			return nil, token, usedTokenGen, NewError(ErrAuth, "禅道 REST API 返回了 HTML 页面而非 JSON，会话可能已失效")
		}
		return nil, token, usedTokenGen, NewError(ErrUpstream, "禅道 REST API 返回了 HTML 页面而非 JSON")
	}
	return respBody, token, usedTokenGen, nil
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
	return c.pageCallWithRetry(ctx, http.MethodGet, module, fn, params, nil)
}

// PagePost executes a form-encoded POST to ZenTao built-in JSON endpoint.
func (c *Client) PagePost(ctx context.Context, module, fn string, params []QueryParam, form url.Values) (json.RawMessage, *APIError) {
	return c.pageCallWithRetry(ctx, http.MethodPost, module, fn, params, form)
}

func (c *Client) pageCallWithRetry(ctx context.Context, method, module, fn string, params []QueryParam, form url.Values) (json.RawMessage, *APIError) {
	data, usedTokenGen, usedPageGen, apiErr := c.pageCallOnce(ctx, method, module, fn, params, form)
	if apiErr == nil {
		c.setPageStatus(true, "")
		return data, nil
	}
	if apiErr.Code == ErrAuth {
		if strings.TrimSpace(c.cfg.SessionCookie) != "" {
			err := NewError(ErrAuth, "禅道页面会话已超时（手动浏览器 Cookie 无法自动续期，请更新 Cookie 或改用账号密码）")
			c.setPageStatus(false, err.Error())
			return nil, err
		}
		// Preserve lock ordering: authMu before pageMu.
		c.InvalidateTokenIfGen(usedTokenGen)
		c.InvalidatePageSessionIfGen(usedPageGen)
		data2, _, _, retryErr := c.pageCallOnce(ctx, method, module, fn, params, form)
		if retryErr == nil {
			c.setPageStatus(true, "")
			return data2, nil
		}
		c.setPageStatus(false, retryErr.Error())
		return nil, retryErr
	}
	return data, apiErr
}

func (c *Client) pageCallOnce(ctx context.Context, method, module, fn string, params []QueryParam, form url.Values) (json.RawMessage, uint64, uint64, *APIError) {
	if err := c.EnsurePageSession(ctx); err != nil {
		return nil, 0, 0, err
	}
	// Read token generation outside pageMu to preserve lock ordering.
	usedTokenGen := c.tokenGenSnapshot()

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
	usedPageGen := c.pageGen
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
		return nil, usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "创建内置页面请求失败", Redact(err.Error(), c.cfg.Secrets()...))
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
		return nil, usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "请求禅道内置 JSON 接口失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxResponseBytes))
	if err != nil {
		return nil, usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "读取禅道内置 JSON 响应失败", Redact(err.Error(), c.cfg.Secrets()...))
	}

	// Detect redirect to login HTML or login URL.
	if resp.StatusCode == http.StatusUnauthorized || isLoginRedirectURL(resp.Request) || looksLikeLoginHTML(body) {
		return nil, usedTokenGen, usedPageGen, NewError(ErrAuth, "禅道页面会话已过期")
	}
	if resp.StatusCode >= 400 {
		return nil, usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "禅道内置 JSON 接口返回 HTTP 错误", Redact(truncate(string(body), 200), c.cfg.Secrets()...))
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
				return json.RawMessage("{}"), usedTokenGen, usedPageGen, nil
			}
		}
	}

	data, apiErr := decodePageEnvelope(body, c.cfg.Secrets())
	return data, usedTokenGen, usedPageGen, apiErr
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
		Status  FlexString      `json:"status"`
		Result  FlexString      `json:"result"`
		Data    json.RawMessage `json:"data"`
		Reason  FlexString      `json:"reason"`
		Message json.RawMessage `json:"message"`
		Locate  FlexString      `json:"locate"`
		Load    FlexString      `json:"load"`
	}
	if err := json.Unmarshal(trimmed, &env); err != nil {
		return nil, NewErrorWithDetail(ErrPageAPI, "解析禅道内置 JSON 包裹失败", Redact(truncate(string(trimmed), 180), secrets...))
	}

	msg := strings.TrimSpace(string(env.Reason))
	if msg == "" {
		msg = formatZenTaoMessage(env.Message)
	}

	// Detect ZenTao 20.4 session timeout / login redirect envelopes BEFORE generic fail handling.
	if isSessionTimeoutEnvelope(string(env.Load), string(env.Locate), msg) {
		return nil, NewError(ErrAuth, "禅道页面会话已超时")
	}

	// Mutation/action failure envelope (ZenTao 20.4 Zin may return boolean result:false).
	resultStr := string(env.Result)
	statusStr := string(env.Status)
	if strings.EqualFold(resultStr, "fail") || strings.EqualFold(resultStr, "false") ||
		strings.EqualFold(statusStr, "fail") || strings.EqualFold(statusStr, "false") {
		if msg == "" {
			msg = "禅道拒绝了该操作"
		}
		return nil, NewErrorWithDetail(ErrUpstream, "禅道操作失败", Redact(msg, secrets...))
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

func isSessionTimeoutEnvelope(load, locate, msg string) bool {
	lowerLoad := strings.ToLower(strings.TrimSpace(load))
	if lowerLoad == "login" || strings.Contains(lowerLoad, "f=login") || strings.Contains(lowerLoad, "user-login") {
		return true
	}
	lowerLocate := strings.ToLower(strings.TrimSpace(locate))
	if strings.Contains(lowerLocate, "f=login") || strings.Contains(lowerLocate, "user-login") {
		return true
	}
	lowerMsg := strings.ToLower(msg)
	for _, kw := range []string{"登录已超时", "重新登入", "重新登录", "请先登录"} {
		if strings.Contains(msg, kw) {
			return true
		}
	}
	for _, kw := range []string{"session expired", "login timeout", "please login"} {
		if strings.Contains(lowerMsg, kw) {
			return true
		}
	}
	return false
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

// resolveSameOriginImageURL normalizes ZenTao image references and enforces that
// the resolved target matches the configured ZenTao server origin exactly.
func (c *Client) resolveSameOriginImageURL(rawSrc string) (string, *APIError) {
	cleaned := stripControlChars(rawSrc)
	if cleaned == "" || strings.HasPrefix(cleaned, "//") {
		return "", NewError(ErrInvalidParams, "图片地址无效")
	}

	if m := reZenTaoImgPlaceholder.FindStringSubmatch(cleaned); len(m) == 3 {
		ext := strings.ToLower(m[2])
		cleaned = fmt.Sprintf("index.php?m=file&f=read&t=%s&fileID=%s", ext, m[1])
	}

	baseParsed, err := url.Parse(c.cfg.BaseURL)
	if err != nil || (baseParsed.Scheme != "http" && baseParsed.Scheme != "https") {
		return "", NewError(ErrInvalidParams, "禅道服务地址无效")
	}

	if idx := strings.IndexAny(cleaned, "/?#"); idx > 0 {
		head := cleaned[:idx]
		if strings.Contains(head, ":") {
			if abs, absErr := url.Parse(cleaned); absErr != nil || (abs.Scheme != "http" && abs.Scheme != "https") {
				return "", NewError(ErrInvalidParams, "不支持的图片协议")
			}
		}
	} else if strings.Contains(cleaned, ":") {
		if abs, absErr := url.Parse(cleaned); absErr != nil || (abs.Scheme != "http" && abs.Scheme != "https") {
			return "", NewError(ErrInvalidParams, "不支持的图片协议")
		}
	}

	if strings.HasPrefix(cleaned, "/") {
		basePath := strings.TrimRight(baseParsed.Path, "/")
		if basePath != "" && !strings.HasPrefix(cleaned, basePath+"/") &&
			(strings.HasPrefix(cleaned, "/index.php") ||
				strings.HasPrefix(cleaned, "/file-read-") ||
				strings.HasPrefix(cleaned, "/data/upload/")) {
			cleaned = basePath + cleaned
		}
	}

	ref, err := url.Parse(cleaned)
	if err != nil {
		return "", NewError(ErrInvalidParams, "图片地址解析失败")
	}
	if ref.IsAbs() && !strings.EqualFold(ref.Scheme, "http") && !strings.EqualFold(ref.Scheme, "https") {
		return "", NewError(ErrInvalidParams, "不支持的图片协议")
	}

	baseWithSlash, err := url.Parse(strings.TrimRight(c.cfg.BaseURL, "/") + "/")
	if err != nil {
		return "", NewError(ErrInvalidParams, "禅道服务地址无效")
	}
	resolved := baseWithSlash.ResolveReference(ref)
	if !sameOrigin(resolved, baseParsed) {
		return "", NewError(ErrInvalidParams, "仅允许加载当前禅道服务器的同源图片")
	}
	return resolved.String(), nil
}

func stripControlChars(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r <= 0x1f || (r >= 0x7f && r <= 0x9f) {
			continue
		}
		b.WriteRune(r)
	}
	return strings.TrimSpace(b.String())
}

func validateRasterImageMIME(respContentType string, body []byte) (string, *APIError) {
	trimmed := bytes.TrimSpace(body)
	headerType := strings.ToLower(strings.TrimSpace(strings.Split(respContentType, ";")[0]))
	detected := strings.ToLower(strings.TrimSpace(strings.Split(http.DetectContentType(body), ";")[0]))

	if strings.Contains(headerType, "svg") || strings.Contains(detected, "svg") ||
		strings.Contains(headerType, "html") || strings.Contains(detected, "html") ||
		bytes.HasPrefix(trimmed, []byte("<")) {
		return "", NewError(ErrUpstream, "禅道返回的内容不是安全的位图图片")
	}

	if safeImageMIMETypes[detected] {
		return detected, nil
	}
	if detected == "application/octet-stream" && headerType == "image/avif" {
		return headerType, nil
	}
	return "", NewError(ErrUpstream, fmt.Sprintf("不支持的图片格式 (%s)", detected))
}

// FetchImage downloads a same-origin ZenTao image using the authenticated page
// session (falling back to REST token as zentaosid when needed), enforcing strict
// origin, redirect, size (5MB), and raster MIME checks.
func (c *Client) FetchImage(ctx context.Context, rawSrc string) ([]byte, string, *APIError) {
	resolvedURL, resolveErr := c.resolveSameOriginImageURL(rawSrc)
	if resolveErr != nil {
		return nil, "", resolveErr
	}

	data, contentType, usedTokenGen, usedPageGen, apiErr := c.fetchImageOnce(ctx, resolvedURL)
	if apiErr != nil && apiErr.Code == ErrAuth {
		if strings.TrimSpace(c.cfg.SessionCookie) != "" {
			return nil, "", NewError(ErrAuth, "禅道页面会话已超时（手动浏览器 Cookie 无法自动续期，请更新 Cookie 或改用账号密码）")
		}
		// Preserve lock ordering: authMu before pageMu.
		c.InvalidateTokenIfGen(usedTokenGen)
		c.InvalidatePageSessionIfGen(usedPageGen)
		retryData, retryType, _, _, retryErr := c.fetchImageOnce(ctx, resolvedURL)
		return retryData, retryType, retryErr
	}
	return data, contentType, apiErr
}

func (c *Client) fetchImageOnce(ctx context.Context, resolvedURL string) ([]byte, string, uint64, uint64, *APIError) {
	pageErr := c.EnsurePageSession(ctx)
	usedTokenGen := c.tokenGenSnapshot()

	c.pageMu.Lock()
	sessName := c.pageSessionName
	sessID := c.pageSessionID
	usedPageGen := c.pageGen
	c.pageMu.Unlock()

	restToken := ""
	if pageErr != nil {
		if tok, tokErr := c.EnsureToken(ctx); tokErr == nil && strings.TrimSpace(tok) != "" {
			restToken = strings.TrimSpace(tok)
			usedTokenGen = c.tokenGenSnapshot()
			if sessName == "" {
				sessName = "zentaosid"
			}
			if sessID == "" {
				sessID = restToken
			}
		} else {
			return nil, "", usedTokenGen, usedPageGen, pageErr
		}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, resolvedURL, nil)
	if err != nil {
		return nil, "", usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "创建图片请求失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Accept", "image/*,*/*;q=0.8")
	req.Header.Set("Referer", c.cfg.BaseURL+"/index.php")
	if strings.TrimSpace(c.cfg.SessionCookie) != "" {
		req.Header.Set("Cookie", strings.TrimSpace(c.cfg.SessionCookie))
	} else if sessName != "" && sessID != "" {
		req.Header.Set("Cookie", sessName+"="+sessID+"; vision=rnd")
	}
	if restToken != "" {
		req.Header.Set("Token", restToken)
	}

	resp, err := c.pageClient.Do(req)
	if err != nil {
		return nil, "", usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "加载禅道图片失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxImageBytes+1))
	if err != nil {
		return nil, "", usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, "读取禅道图片响应失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	if len(body) > maxImageBytes {
		return nil, "", usedTokenGen, usedPageGen, NewError(ErrUpstream, "图片体积超过 5MB 限制")
	}

	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden ||
		isLoginRedirectURL(resp.Request) || looksLikeLoginHTML(body) {
		return nil, "", usedTokenGen, usedPageGen, NewError(ErrAuth, "禅道图片访问需要重新登录")
	}
	if resp.StatusCode >= 400 {
		return nil, "", usedTokenGen, usedPageGen, NewErrorWithDetail(ErrUpstream, fmt.Sprintf("加载禅道图片返回 HTTP %d", resp.StatusCode), "")
	}

	mimeType, mimeErr := validateRasterImageMIME(resp.Header.Get("Content-Type"), body)
	if mimeErr != nil {
		return nil, "", usedTokenGen, usedPageGen, mimeErr
	}
	return body, mimeType, usedTokenGen, usedPageGen, nil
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
			keys := make([]string, 0, len(m))
			for k := range m {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			parts := make([]string, 0, len(keys))
			for _, k := range keys {
				if msg := formatZenTaoMessage(m[k]); msg != "" {
					parts = append(parts, k+": "+msg)
				}
			}
			return strings.Join(parts, "; ")
		}
	}
	if d[0] == '[' {
		var arr []json.RawMessage
		if err := json.Unmarshal(d, &arr); err == nil {
			parts := make([]string, 0, len(arr))
			for _, item := range arr {
				if msg := formatZenTaoMessage(item); msg != "" {
					parts = append(parts, msg)
				}
			}
			return strings.Join(parts, "; ")
		}
	}
	return truncate(string(d), 200)
}
