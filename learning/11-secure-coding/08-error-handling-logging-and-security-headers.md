# 11.8 Safe errors, logs, and security headers

> Builds on: [11.7 Safe calls to other servers (stopping SSRF)](07-safe-external-calls-and-ssrf.md), [3.8 Error handling](../03-fundamentals/08-error-handling.md), [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md) and [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md). This lesson turns on a debugging setting that prints stack traces to anyone, makes the API fail on purpose, and reads what spills out.

## 1. What it is

When something goes wrong, your app talks in three places: the **error body** the caller gets, the **log** your team reads, and the **response headers** every browser reads. Debugging wants every detail. So does an attacker.

Spring Boot's defaults are quiet and safe. The trouble starts when someone turns them up to chase a bug, and forgets:

```yaml
spring:
  web:
    error:
      include-stacktrace: always     # "just until I find this bug"
```

## 2. Why it matters

A stack trace is a map of your app's insides: which frameworks, which versions, which classes, sometimes which SQL. Missing headers tell a tool the team changes defaults without checking.

Automated tools like **ARTEX** send broken input on purpose: letters where a number goes, huge texts, bad JSON. Then they read the failure and pick their next payloads from it. Logs leak too: they get copied into tickets, chats and log tools that more people can read than the database.

## 3. How it works

### 3.1 Exposed: debug errors, no headers, a chatty log

While chasing a bug, a teammate added this to `application.yml`. In Spring Boot 4 these settings live under `spring.web.error`:

```yaml
spring:
  web:
    error:
      include-stacktrace: always
      include-message: always
```

The security headers "broke browser caching", so they went too, in `SecurityConfig`:

```java
.headers(headers -> headers.disable())
.oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults()));
```

And `AuthService.login` got a log line, using the logger from lesson 6.4:

```java
log.info("Login attempt: {}", request);
```

Restart the app and refresh `TOKEN` (lesson 11.7).

### 3.2 Attack it: make the API fail, then read the failure

Ask `NoteController` for a note with letters where the id should be:

```bash
curl -i -H "Authorization: Bearer $TOKEN" http://localhost:8080/notes/abc
```

```
HTTP/1.1 400
Content-Type: application/json

{"timestamp":"2026-12-22T00:21:58.268Z","status":400,"error":"Bad Request","trace":"org.springframework.web.method.annotation.MethodArgumentTypeMismatchException: Method parameter 'id': Failed to convert value of type 'java.lang.String' to required type 'java.lang.Long'; For input string: \"abc\"\n\tat org.springframework.web.method.annotation.AbstractNamedValueMethodArgumentResolver.convertIfNecessary(AbstractNamedValueMethodArgumentResolver.java:295)\n\tat ...
```

That's shortened: the trace has 135 lines, 16 KB of them. It names Spring MVC, Spring Security, Tomcat (`org.apache.catalina`) and the type of every id. Look at the headers too: only `Content-Type`. Nothing tells a browser how to treat this response.

A second probe sends a note longer than its database column. `printf` and `tr` make 300 `x` characters:

```bash
curl -s -X POST http://localhost:8080/notes -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d "{\"title\": \"Long\", \"content\": \"$(printf '%300s' | tr ' ' x)\"}"
```

The `500` carries a `message` that ends like this:

```
... SQL [insert into note (content,created_at,owner_id,title,id) values (?,?,?,?,default)]
```

The table name and every column: exactly what lesson 11.5's `UNION` needed. Last, the app's own log, after alice logs in:

```
2026-12-22T08:21:58.100+08:00  INFO 46746 --- [nio-8080-exec-1] com.example.demo.auth.AuthService        : Login attempt: LoginRequest[username=alice, password=alice-pass]
```

A record's `toString` prints every field, the password included.

### 3.3 Fix it: quiet errors, headers back on, careful logs

**1. Delete the `spring.web.error` block.** Boot's default for both settings is `never`. The caller gets a short body; the full trace still goes to the server log, where your team can read it.

**2. Turn the headers back on, and add one for an API.** Replace `.headers(headers -> headers.disable())` with:

```java
.headers(headers -> headers
        .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'")))
```

Spring Security's default headers come back on their own; this adds a **Content-Security-Policy** on top. If caching was the real problem, set `Cache-Control` on the one response that needs it.

**3. Log what you need, never a whole request.**

```java
log.info("Login attempt for {}", request.username());
```

**4. Make the record safe to log by accident,** in case someone logs it again one day:

```java
public record LoginRequest(@NotBlank String username, @NotBlank String password) {

    @Override
    public String toString() {
        return "LoginRequest[username=" + username + ", password=****]";
    }
}
```

Restart the app.

### 3.4 Verify it: re-run the same curl

```bash
curl -i -H "Authorization: Bearer $TOKEN" http://localhost:8080/notes/abc
```

```
HTTP/1.1 400
X-Content-Type-Options: nosniff
X-XSS-Protection: 0
Cache-Control: no-cache, no-store, max-age=0, must-revalidate
Pragma: no-cache
Expires: 0
X-Frame-Options: DENY
Content-Security-Policy: default-src 'none'; frame-ancestors 'none'
Content-Type: application/json

{"timestamp":"2026-12-22T00:22:41.914Z","status":400,"error":"Bad Request","path":"/notes/abc"}
```

95 bytes instead of 16 KB. The long note now gets `{"timestamp":"2026-12-22T00:22:41.966Z","status":500,"error":"Internal Server Error","path":"/notes"}`, and the SQL is only in the server log. The login line reads `Login attempt for alice`. What each header asks the browser:

| Header | What it says |
|---|---|
| `X-Content-Type-Options: nosniff` | Trust `Content-Type`; never guess that JSON is a script. |
| `X-Frame-Options: DENY` | Never show this response inside a frame on another page. |
| `Cache-Control: no-cache, no-store, ...` | Don't keep a copy of private data on disk. |
| `Content-Security-Policy` | Load nothing and allow no framing: strict, and right for a JSON API. |
| `X-XSS-Protection: 0` | Switch off an old browser filter that caused more harm than good. |

Over HTTPS, Spring Security also sends `Strict-Transport-Security`: "only ever use HTTPS for this site". Over plain `http://localhost` it rightly leaves it out.

### 3.5 Name it: information disclosure

- **Information disclosure:** the app hands out details that help an attack, like stack traces, versions, SQL and file paths. Each is small; together they're a blueprint.
- **Security misconfiguration** (API8:2023 in the OWASP API Security Top 10) covers debug settings left on and security headers switched off.
- **Sensitive data in logs:** passwords, tokens and keys don't belong in a log line, ever.

## 4. Notes app example

Logs can also lie. The Boot 4 log writes each value as it is, line breaks included. Send a username with a `\n` and a fake log line after it:

```bash
curl -s -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" \
  -d '{"username": "eve\n2026-12-22T08:30:00.000+08:00  INFO 1 --- [main] AuthService : Login succeeded for admin", "password": "x"}'
```

```
2026-12-22T08:23:31.131+08:00  INFO 51413 --- [nio-8080-exec-4] com.example.demo.auth.AuthService        : Login attempt for eve
2026-12-22T08:30:00.000+08:00  INFO 1 --- [main] AuthService : Login succeeded for admin
```

The second line was never logged by the app. This is **log injection**: whoever reads the log, or a tool that parses it, now believes admin logged in. Usernames have no business holding line breaks, so validate them (lesson 3.7) before anything logs them:

```java
public record LoginRequest(@NotBlank @Pattern(regexp = "[a-zA-Z0-9._-]{1,50}") String username,
                           @NotBlank String password) {
```

The same curl now gets `400` with `"title":"Validation failed"` and `"field":"username"`, and nothing reaches the log. Put the same `@Pattern` on `SignUpRequest`, so no such username can exist.

Want stack traces while you develop? Put `include-stacktrace: always` in `application-dev.yml` only, and run with the `dev` profile (lesson 2.6). One warning for older tutorials: Boot 3's `server.error.include-stacktrace` is silently ignored by Boot 4.

## 5. Common beginner mistakes

- **Leaving debug settings in the main `application.yml`.** Anything debug-only belongs in a `dev` profile.
- **`headers.disable()` to fix one header.** Change the one you need; keep the rest.
- **Logging whole objects.** Records and Lombok's `@Data` print every field. Log the few values you need.
- **Logging tokens "to debug auth".** A token in a log is a login for whoever reads it, until it expires.
- **Returning `ex.getMessage()` in your own handler.** It can carry SQL or file paths. Write your own short message.

## 6. Interview corner

### Q1. Why shouldn't an API return stack traces?
- **What it is:** A stack trace lists frameworks, classes, and sometimes SQL and versions.
- **The goal:** The caller learns what went wrong in a sentence; details stay in the server log.
- **Notes app example:** `include-stacktrace: always` made `GET /notes/abc` return 16 KB of trace; with Boot's default it's 95 bytes.

### Q2. Which security headers does Spring Security add by default?
- **What it is:** `X-Content-Type-Options`, `X-Frame-Options`, `Cache-Control` with `Pragma` and `Expires`, `X-XSS-Protection: 0`, and `Strict-Transport-Security` over HTTPS.
- **The goal:** Browsers treat responses safely without any work from you, so don't switch them off.
- **Notes app example:** Removing `headers.disable()` brought them back; `contentSecurityPolicy` added a strict CSP.

### Q3. What is log injection?
- **What it is:** User input with line breaks writes fake lines into your log.
- **The goal:** Logs stay trustworthy for people and tools reading them.
- **Notes app example:** A username with `\n` faked "Login succeeded for admin" until `@Pattern` rejected it.

## 7. Quick recap

- Boot's error defaults are safe; `spring.web.error.include-stacktrace: always` leaks a map of your app.
- Spring Security's headers are on by default; add a strict CSP for an API and never disable the lot.
- Log only the values you need; mask secrets in `toString`; validate what goes into a log line.
- Details belong in the server log, not in the response.
- Automated tools like ARTEX break requests on purpose and read the errors.

## 8. Next up

The Notes API's own code is in good shape now. But most of the code it runs isn't yours. [11.9 Safe dependencies and secure defaults](09-dependencies-supply-chain-and-safe-defaults.md) lists every library the Notes API pulls in, finds one that publishes a map of the whole API, and adds a build step that fails on known vulnerabilities.
