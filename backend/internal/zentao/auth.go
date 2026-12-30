package zentao

import (
	"bytes"
	"context"
	"crypto/md5"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strconv"
	"strings"
)

// EnsureToken guarantees a RESTful API v1 token is cached or exchanges
// account/password at POST /api.php/v1/tokens, falling back to an active
// zentaosid page session when /api.php/v1/tokens is unavailable or returns HTML.
func (c *Client) EnsureToken(ctx context.Context) (string, *APIError) {
	return c.ensureToken(ctx, true)
}

func (c *Client) ensureToken(ctx context.Context, allowPageFallback bool) (string, *APIError) {
	c.authMu.Lock()
	if c.token != "" {
		tok := c.token
		c.authMu.Unlock()
		return tok, nil
	}
	if strings.TrimSpace(c.cfg.APIToken) != "" {
		c.token = strings.TrimSpace(c.cfg.APIToken)
		c.tokenGen++
		c.restOK = true
		c.restErr = ""
		tok := c.token
		c.authMu.Unlock()
		return tok, nil
	}
	_, apiErr := c.refreshTokenLocked(ctx)
	if apiErr == nil {
		tok := c.token
		c.authMu.Unlock()
		return tok, nil
	}
	c.authMu.Unlock()

	if allowPageFallback {
		// Try reusing an existing zentaosid cookie (ZenTao 20.4 accepts it as HTTP_TOKEN).
		sid := extractSessionIDFromCookie(c.cfg.SessionCookie)
		if sid == "" {
			sid = c.currentPageSessionID()
		}
		if sid == "" && strings.TrimSpace(c.cfg.Username) != "" && strings.TrimSpace(c.cfg.Password) != "" {
			if pageErr := c.EnsurePageSession(ctx); pageErr == nil {
				sid = c.currentPageSessionID()
			}
		}
		if sid != "" {
			c.authMu.Lock()
			c.token = sid
			c.tokenGen++
			c.restOK = true
			c.restErr = ""
			c.authMu.Unlock()
			return sid, nil
		}
	}
	return "", apiErr
}

func extractSessionIDFromCookie(cookieHeader string) string {
	for _, part := range strings.Split(cookieHeader, ";") {
		kv := strings.SplitN(strings.TrimSpace(part), "=", 2)
		if len(kv) == 2 && strings.EqualFold(strings.TrimSpace(kv[0]), "zentaosid") {
			if v := strings.TrimSpace(kv[1]); v != "" {
				return v
			}
		}
	}
	return ""
}

func (c *Client) currentPageSessionID() string {
	c.pageMu.Lock()
	defer c.pageMu.Unlock()
	if !c.pageReady {
		return ""
	}
	return strings.TrimSpace(c.pageSessionID)
}

func (c *Client) refreshTokenLocked(ctx context.Context) (string, *APIError) {
	if strings.TrimSpace(c.cfg.APIToken) != "" {
		// User provided a static token; don't overwrite unless account/password exist.
		if strings.TrimSpace(c.cfg.Password) == "" {
			c.token = strings.TrimSpace(c.cfg.APIToken)
			return c.token, nil
		}
	}
	if strings.TrimSpace(c.cfg.Username) == "" || strings.TrimSpace(c.cfg.Password) == "" {
		err := NewError(ErrAuth, "缺少禅道账号或密码，无法获取 REST API Token")
		c.restOK = false
		c.restErr = err.Error()
		return "", err
	}

	payload, _ := json.Marshal(map[string]string{
		"account":  c.cfg.Username,
		"password": c.cfg.Password,
	})
	endpoint := c.cfg.BaseURL + "/api.php/v1/tokens"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return "", NewErrorWithDetail(ErrUpstream, "创建认证请求失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient.Do(req)
	if err != nil {
		apiErr := NewErrorWithDetail(ErrUpstream, "连接禅道 REST API 失败", Redact(err.Error(), c.cfg.Secrets()...))
		c.restOK = false
		c.restErr = apiErr.Error()
		return "", apiErr
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))

	if resp.StatusCode >= 400 {
		msg := extractRestError(body)
		apiErr := NewErrorWithDetail(ErrAuth, "禅道 REST API 登录失败", Redact(msg, c.cfg.Secrets()...))
		apiErr.Status = resp.StatusCode
		c.restOK = false
		c.restErr = apiErr.Error()
		return "", apiErr
	}

	if bytes.HasPrefix(bytes.TrimSpace(body), []byte("<")) {
		apiErr := NewError(ErrUpstream, "禅道 REST Token 接口 (/api.php/v1/tokens) 返回了 HTML 页面而非 JSON，请检查地址/上下文路径或代理配置")
		c.restOK = false
		c.restErr = apiErr.Error()
		return "", apiErr
	}

	var parsed struct {
		Token string `json:"token"`
		Error string `json:"error"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		apiErr := NewErrorWithDetail(ErrUpstream, "解析禅道 Token 响应失败", truncate(Redact(string(body), c.cfg.Secrets()...), 180))
		c.restOK = false
		c.restErr = apiErr.Error()
		return "", apiErr
	}
	if strings.TrimSpace(parsed.Token) == "" {
		msg := parsed.Error
		if msg == "" {
			msg = "响应中未返回 token"
		}
		apiErr := NewErrorWithDetail(ErrAuth, "禅道 REST API 未签发 Token", Redact(msg, c.cfg.Secrets()...))
		c.restOK = false
		c.restErr = apiErr.Error()
		return "", apiErr
	}

	c.token = strings.TrimSpace(parsed.Token)
	c.tokenGen++
	c.restOK = true
	c.restErr = ""
	return c.token, nil
}

func (c *Client) InvalidateToken() {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	if strings.TrimSpace(c.cfg.APIToken) == "" || strings.TrimSpace(c.cfg.Password) != "" {
		c.token = ""
		c.tokenGen++
	}
}

func (c *Client) InvalidateTokenIfGen(expectedGen uint64) {
	c.authMu.Lock()
	defer c.authMu.Unlock()
	if c.tokenGen != expectedGen {
		return
	}
	if strings.TrimSpace(c.cfg.APIToken) == "" || strings.TrimSpace(c.cfg.Password) != "" {
		c.token = ""
		c.tokenGen++
	}
}

// EnsurePageSession establishes a verified zentaosid cookie session for ZenTao
// built-in JSON page endpoints (/index.php?m=...&t=json).
// Lock ordering rule: never acquire authMu while holding pageMu.
func (c *Client) EnsurePageSession(ctx context.Context) *APIError {
	c.pageMu.Lock()
	ready := c.pageReady
	c.pageMu.Unlock()
	if ready {
		return nil
	}

	// Fetch/read REST token BEFORE acquiring pageMu to preserve lock ordering.
	restToken := ""
	if strings.TrimSpace(c.cfg.SessionCookie) == "" {
		if tok, err := c.ensureToken(ctx, false); err == nil {
			restToken = strings.TrimSpace(tok)
		}
	}

	c.pageMu.Lock()
	defer c.pageMu.Unlock()
	if c.pageReady {
		return nil
	}
	return c.refreshPageSessionLocked(ctx, restToken)
}

func (c *Client) refreshPageSessionLocked(ctx context.Context, restToken string) *APIError {
	// Tier 1: user-supplied browser Cookie header.
	if strings.TrimSpace(c.cfg.SessionCookie) != "" {
		c.pageSessionName = ""
		c.pageSessionID = ""
		if c.verifyPageSessionLocked(ctx, "", "") {
			c.pageReady = true
			c.pageGen++
			c.pageOK = true
			c.pageErr = ""
			return nil
		}
		apiErr := NewError(ErrPageAPI, "提供的浏览器 Cookie 未通过禅道页面会话校验")
		c.pageReady = false
		c.pageOK = false
		c.pageErr = apiErr.Error()
		return apiErr
	}

	// Tier 2: In ZenTao 16.5-20.4, the REST v1 Token is also an authenticated zentaosid.
	if restToken != "" {
		if c.verifyPageSessionLocked(ctx, "zentaosid", restToken) {
			c.pageSessionName = "zentaosid"
			c.pageSessionID = restToken
			c.pageReady = true
			c.pageGen++
			c.pageOK = true
			c.pageErr = ""
			return nil
		}
	}

	// Tier 3: Classic getSessionID + m=user&f=login&t=json (salted MD5, then plain fallback).
	if strings.TrimSpace(c.cfg.Username) == "" || strings.TrimSpace(c.cfg.Password) == "" {
		err := NewError(ErrPageAPI, "未提供账号密码或浏览器 Cookie，内置页面 JSON 接口不可用")
		c.pageOK = false
		c.pageErr = err.Error()
		return err
	}

	sessName, sessID, randVal, apiErr := c.fetchSessionIDLocked(ctx)
	if apiErr != nil {
		c.pageOK = false
		c.pageErr = apiErr.Error()
		return apiErr
	}

	hashedPassword := md5Hex(md5Hex(c.cfg.Password) + strconv.Itoa(randVal))
	ok, newSID, errMsg := c.attemptPageLoginLocked(ctx, sessName, sessID, hashedPassword, randVal)
	if ok && c.verifyPageSessionLocked(ctx, sessName, newSID) {
		c.pageSessionName = sessName
		c.pageSessionID = newSID
		c.pageReady = true
		c.pageGen++
		c.pageOK = true
		c.pageErr = ""
		return nil
	}

	// Plain password fallback.
	ok2, newSID2, errMsg2 := c.attemptPageLoginLocked(ctx, sessName, sessID, c.cfg.Password, randVal)
	if ok2 && c.verifyPageSessionLocked(ctx, sessName, newSID2) {
		c.pageSessionName = sessName
		c.pageSessionID = newSID2
		c.pageReady = true
		c.pageGen++
		c.pageOK = true
		c.pageErr = ""
		return nil
	}

	finalErr := errMsg2
	if finalErr == "" {
		finalErr = errMsg
	}
	if finalErr == "" {
		finalErr = "页面会话未通过登录态校验"
	}
	apiErr = NewErrorWithDetail(ErrPageAPI, "禅道内置页面接口登录失败", Redact(finalErr, c.cfg.Secrets()...))
	c.pageReady = false
	c.pageOK = false
	c.pageErr = apiErr.Error()
	return apiErr
}

// verifyPageSessionLocked issues a lightweight read-only GET to m=my&f=todo&type=all&t=json
// and confirms ZenTao returns an authenticated payload instead of a login page.
func (c *Client) verifyPageSessionLocked(ctx context.Context, sessName, sessID string) bool {
	ordered := []QueryParam{
		{Key: "m", Value: "my"},
		{Key: "f", Value: "todo"},
		{Key: "type", Value: "all"},
		{Key: "t", Value: "json"},
	}
	if c.cfg.SessionCookie == "" && sessName != "" && sessID != "" {
		ordered = append(ordered, QueryParam{Key: sessName, Value: sessID})
	}
	endpoint := c.cfg.BaseURL + "/index.php?" + EncodeOrderedQuery(ordered...)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return false
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	if strings.TrimSpace(c.cfg.SessionCookie) != "" {
		req.Header.Set("Cookie", strings.TrimSpace(c.cfg.SessionCookie))
	} else if sessName != "" && sessID != "" {
		req.Header.Set("Cookie", sessName+"="+sessID+"; vision=rnd")
	}

	resp, err := c.pageClient.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || isLoginRedirectURL(resp.Request) {
		return false
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 512*1024))
	if err != nil {
		return false
	}
	data, apiErr := decodePageEnvelope(body, c.cfg.Secrets())
	if apiErr != nil {
		return false
	}
	var probe map[string]json.RawMessage
	if err := json.Unmarshal(data, &probe); err != nil {
		return false
	}
	_, hasTodos := probe["todos"]
	_, hasAccount := probe["account"]
	return hasTodos || hasAccount
}

func (c *Client) fetchSessionIDLocked(ctx context.Context) (string, string, int, *APIError) {
	endpoint := c.cfg.BaseURL + "/index.php?m=api&f=getSessionID&t=json"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return "", "", 0, NewErrorWithDetail(ErrUpstream, "创建会话请求失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.pageClient.Do(req)
	if err != nil {
		return "", "", 0, NewErrorWithDetail(ErrUpstream, "访问禅道 getSessionID 失败", Redact(err.Error(), c.cfg.Secrets()...))
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))

	data, apiErr := decodePageEnvelope(body, c.cfg.Secrets())
	if apiErr != nil {
		return "", "", 0, apiErr
	}
	var payload struct {
		SessionName string  `json:"sessionName"`
		SessionID   string  `json:"sessionID"`
		Rand        FlexInt `json:"rand"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return "", "", 0, NewErrorWithDetail(ErrPageAPI, "解析禅道 getSessionID 数据失败", truncate(Redact(string(data), c.cfg.Secrets()...), 160))
	}
	if payload.SessionName == "" {
		payload.SessionName = "zentaosid"
	}
	if payload.SessionID == "" {
		return "", "", 0, NewError(ErrPageAPI, "禅道 getSessionID 未返回 sessionID")
	}
	return payload.SessionName, payload.SessionID, int(payload.Rand), nil
}

func (c *Client) attemptPageLoginLocked(ctx context.Context, sessName, sessID, password string, randVal int) (bool, string, string) {
	q := url.Values{}
	q.Set("m", "user")
	q.Set("f", "login")
	q.Set("t", "json")
	if sessName != "" && sessID != "" {
		q.Set(sessName, sessID)
	}
	endpoint := c.cfg.BaseURL + "/index.php?" + q.Encode()

	form := url.Values{}
	form.Set("account", c.cfg.Username)
	form.Set("password", password)
	form.Set("verifyRand", strconv.Itoa(randVal))
	form.Set("passwordStrength", "1")
	form.Set("keepLogin", "on")
	form.Set("referer", "/")

	secrets := append(c.cfg.Secrets(), password, sessID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return false, sessID, Redact(err.Error(), secrets...)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	if sessName != "" && sessID != "" {
		req.Header.Set("Cookie", sessName+"="+sessID)
	}

	resp, err := c.pageClient.Do(req)
	if err != nil {
		return false, sessID, Redact(err.Error(), secrets...)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))

	// Capture any rotated zentaosid cookie issued on login.
	activeSID := sessID
	for _, ck := range resp.Cookies() {
		if ck.Name == sessName && strings.TrimSpace(ck.Value) != "" {
			activeSID = strings.TrimSpace(ck.Value)
			secrets = append(secrets, activeSID)
		}
	}

	var envelope struct {
		Status  FlexString      `json:"status"`
		Result  FlexString      `json:"result"`
		Reason  FlexString      `json:"reason"`
		Message json.RawMessage `json:"message"`
		User    json.RawMessage `json:"user"`
		Locate  FlexString      `json:"locate"`
		Load    FlexString      `json:"load"`
		Data    json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(bytes.TrimSpace(body), &envelope); err != nil {
		return false, activeSID, truncate(Redact(string(body), secrets...), 160)
	}
	msg := strings.TrimSpace(string(envelope.Reason))
	if msg == "" {
		msg = formatZenTaoMessage(envelope.Message)
	}
	if isSessionTimeoutEnvelope(string(envelope.Load), string(envelope.Locate), msg) {
		if msg == "" {
			msg = "登录被重定向回登录页"
		}
		return false, activeSID, msg
	}
	if strings.EqualFold(string(envelope.Status), "success") || strings.EqualFold(string(envelope.Result), "success") {
		// Reject JSON-wrapped login forms returned with HTTP 200 status=success.
		if len(bytes.TrimSpace(envelope.Data)) > 0 {
			if inner, err := decodePageEnvelope(body, c.cfg.Secrets()); err != nil && err.Code == ErrAuth {
				return false, activeSID, "登录未通过校验"
			} else if err == nil && isJSONLoginPayload(inner) {
				return false, activeSID, "登录未通过校验"
			}
		}
		return true, activeSID, ""
	}
	if len(bytes.TrimSpace(envelope.User)) > 2 {
		return true, activeSID, ""
	}
	if msg == "" {
		msg = "账号或密码被拒绝"
	}
	return false, activeSID, msg
}

func (c *Client) resetPageSessionLocked() {
	c.pageReady = false
	c.pageSessionName = ""
	c.pageSessionID = ""
	c.pageGen++
	if jar, err := cookiejar.New(nil); err == nil {
		c.pageClient.Jar = jar
	}
}

func (c *Client) InvalidatePageSession() {
	c.pageMu.Lock()
	defer c.pageMu.Unlock()
	if strings.TrimSpace(c.cfg.SessionCookie) == "" {
		c.resetPageSessionLocked()
	}
}

func (c *Client) InvalidatePageSessionIfGen(expectedGen uint64) {
	c.pageMu.Lock()
	defer c.pageMu.Unlock()
	if c.pageGen != expectedGen {
		return
	}
	if strings.TrimSpace(c.cfg.SessionCookie) == "" {
		c.resetPageSessionLocked()
	}
}

func md5Hex(s string) string {
	sum := md5.Sum([]byte(s))
	return hex.EncodeToString(sum[:])
}
