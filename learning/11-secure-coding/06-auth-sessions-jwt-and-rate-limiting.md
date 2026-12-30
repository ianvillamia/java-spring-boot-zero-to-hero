# 11.6 Safe logins: tokens, sessions, and rate limiting

> Builds on: [11.5 Stopping injection with safe JPA queries](05-safe-queries-and-injection.md), [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md) for JWTs, BCrypt and stateless APIs, and [7.7 HashMap vs ConcurrentHashMap](../07-java-concurrency/07-hashmap-vs-concurrenthashmap.md). This lesson swaps HTTP Basic for a login endpoint that hands out tokens, then guesses passwords at it, one curl at a time.

### Prerequisite check: the resource server starter

```bash
grep -c "spring-boot-starter-security-oauth2-resource-server" pom.xml
```

If it prints `0`, add this inside `<dependencies>`. It brings the classes that sign and check tokens:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security-oauth2-resource-server</artifactId>
</dependency>
```

Tokens are signed with a secret key, and like lesson 11.2's secrets it lives in an environment variable. Make a random one in the terminal that starts the app:

```bash
export NOTES_JWT_SECRET="$(openssl rand -base64 32)"
```

## 1. What it is

A login endpoint swaps a username and password for a **token**. The client sends the token with every request, as `Authorization: Bearer <token>`, so the password travels only once. A safe login also refuses to be guessed at, and hands out tokens that stop working on their own, soon. The first Notes login does neither:

```java
AppUser user = appUserRepository.findByUsername(request.username())
        .filter(found -> found.getPassword().equals(request.password()))   // guess again, as often as you like
        .orElseThrow(BadLoginException::new);
```

## 2. Why it matters

People pick guessable passwords and reuse them, and lists of leaked passwords are public. A login that answers every guess instantly lets a machine try thousands an hour, for free.

This is the third step of the chain from lesson 11.1. **ARTEX** takes the usernames it collected and sends common and leaked passwords to every login it found. When one works, it keeps the token. If that token never expires, the tool stays logged in long after anyone notices.

## 3. How it works

### 3.1 Exposed: a login that never says "slow down"

A teammate replaced HTTP Basic with token logins. First, one key for signing tokens (`JwtEncoder`) and checking them (`JwtDecoder`), in a `JwtConfig` class in a new `auth` package:

```java
@Configuration
public class JwtConfig {
    private final SecretKey key;

    public JwtConfig(@Value("${notes.jwt.secret}") String secret) {
        this.key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean JwtEncoder jwtEncoder() { return new NimbusJwtEncoder(new ImmutableSecret<>(key)); }
    @Bean JwtDecoder jwtDecoder() { return NimbusJwtDecoder.withSecretKey(key).build(); }
}
```

Add `notes.jwt.secret: ${NOTES_JWT_SECRET}` to `application.yml`. A `TokenService` builds each token. Spot what's missing:

```java
public String issue(String username) {
    JwtClaimsSet claims = JwtClaimsSet.builder()
            .subject(username)
            .issuedAt(Instant.now())          // no expiry: the token works forever
            .build();
    JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
    return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
}
```

An `AuthService.login(LoginRequest request)` runs the check from section 1 and returns `new TokenResponse(tokenService.issue(user.getUsername()))`. Both are small records: `LoginRequest(username, password)` and `TokenResponse(token)`. An `AuthController` with `@RequestMapping("/api/auth")` maps it to `POST /api/auth/login`, and `GlobalExceptionHandler` turns `BadLoginException` into a `401` `ProblemDetail`. Last, `SecurityConfig` lets anyone reach the login, and reads tokens instead of HTTP Basic:

```java
.requestMatchers(HttpMethod.POST, "/users", "/api/auth/login").permitAll()
.anyRequest().authenticated())
.oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults()));   // replaces .httpBasic(...)
```

Delete the `UserDetailsService` bean from lesson 11.3, since the login checks passwords now, and restart. `NoteController` needs no change: `authentication.getName()` now returns the username stored in the token.

### 3.2 Attack it: guess alice's password by hand

Try one common password:

```bash
curl -i -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" \
  -d '{"username": "alice", "password": "123456"}'
```

```
HTTP/1.1 401
Content-Type: application/problem+json

{"detail":"Wrong username or password","status":401,"title":"Login failed"}
```

A clean `401`, which is correct. Press the up arrow, change the password to `password`, and send it. Then try `qwerty`. Both get the same `401`.

Every answer is instant, and nothing changes after the third miss, or the three-hundredth. A tool's next guess costs exactly what its first one did. Sooner or later its list reaches the real password:

```bash
curl -s -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" \
  -d '{"username": "alice", "password": "alice-pass"}'
```

```
{"token":"eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhbGljZSIsImlhdCI6MTc5Nzg5ODQxMn0.<signature>"}
```

The signature at the end is shortened here. Lesson 6.2 said anyone can read a JWT: its parts are split by dots, and the middle one holds the claims. Decode it; the `==` pads it so `base64` reads all of it:

```bash
TOKEN='paste-the-whole-token-here'
echo "$(echo "$TOKEN" | cut -d. -f2)==" | base64 -d
```

```
{"sub":"alice","iat":1797898412}
```

Who it's for (`sub`) and when it was issued (`iat`), but no `exp`. This token works forever. Copy it once, from a log or a shared laptop, and you are alice until someone changes the signing key. (On Linux, `base64` may print `invalid input` after the JSON; the JSON is still complete.)

### 3.3 Fix it: count misses, make the caller wait, expire tokens

**1. Count failed logins per key.** A `LoginAttempts` bean keeps a count and the time of the first miss. It uses a `ConcurrentHashMap` (lesson 7.7), because many requests update it at once:

```java
@Component
public class LoginAttempts {
    private static final Duration WINDOW = Duration.ofMinutes(15);

    private record Failures(int count, Instant firstAt) { }

    private final ConcurrentHashMap<String, Failures> failures = new ConcurrentHashMap<>();

    public void recordFailure(String key) {
        failures.merge(key, new Failures(1, Instant.now()),
                (old, fresh) -> expired(old) ? fresh : new Failures(old.count() + 1, old.firstAt()));
    }
```

`merge` adds the first miss, or counts one more, in one safe step. A count older than 15 minutes starts over. The rest of the class throws `TooManyLoginAttemptsException`, a `RuntimeException` with one field, `Duration retryAfter`, and its getter:

```java
    // Throws once the key has used up its limit; the exception says how long to wait
    public void checkAllowed(String key, int limit) {
        Failures f = failures.get(key);
        if (f != null && !expired(f) && f.count() >= limit) {
            throw new TooManyLoginAttemptsException(Duration.between(Instant.now(), f.firstAt().plus(WINDOW)));
        }
    }

    public void reset(String key) { failures.remove(key); }

    private boolean expired(Failures f) { return f.firstAt().plus(WINDOW).isBefore(Instant.now()); }
}
```

**2. Check the limits before the password, count after a miss.** Two keys: the account, allowed 5 misses, and the caller's IP address, allowed 20. The controller gets the IP from a new `HttpServletRequest httpRequest` parameter, with `httpRequest.getRemoteAddr()`:

```java
public TokenResponse login(LoginRequest request, String ip) {
    String account = "user:" + request.username();
    String client = "ip:" + ip;
    loginAttempts.checkAllowed(account, 5);
    loginAttempts.checkAllowed(client, 20);
    Optional<AppUser> user = appUserRepository.findByUsername(request.username())
            .filter(found -> found.getPassword().equals(request.password()));
    if (user.isEmpty()) {
        loginAttempts.recordFailure(account);
        loginAttempts.recordFailure(client);
        throw new BadLoginException();
    }
    loginAttempts.reset(account);
    return new TokenResponse(tokenService.issue(user.get().getUsername()));
}
```

**3. Answer `429 Too Many Requests` with a `Retry-After` header.** In `GlobalExceptionHandler`, a `ResponseEntity` (lesson 3.3) can carry the header:

```java
@ExceptionHandler(TooManyLoginAttemptsException.class)
public ResponseEntity<ProblemDetail> handleTooMany(TooManyLoginAttemptsException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.TOO_MANY_REQUESTS, "Too many failed logins. Try again later.");
    problem.setTitle("Too many login attempts");
    return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
            .header(HttpHeaders.RETRY_AFTER, String.valueOf(ex.getRetryAfter().toSeconds()))
            .body(problem);
}
```

**4. Give every token 15 minutes.** In `issue`, keep `Instant now = Instant.now()` and add `.expiresAt(now.plus(Duration.ofMinutes(15)))` to the builder. Once that time has passed, `JwtDecoder` refuses the token with a `401`. The API keeps `SessionCreationPolicy.STATELESS` from lesson 11.3, so there's no session cookie to steal either. Restart the app.

### 3.4 Verify it: re-run the same curl

The restart cleared the counters. Send the same wrong-password curl five times; each still gets `401`. The sixth:

```bash
curl -i -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" \
  -d '{"username": "alice", "password": "123456"}'
```

```
HTTP/1.1 429
Retry-After: 899
Content-Type: application/problem+json

{"detail":"Too many failed logins. Try again later.","status":429,"title":"Too many login attempts"}
```

`Retry-After` counts seconds: 15 minutes, minus the second your tries took. Even `alice-pass` gets `429` now, so a tool can't tell when it guessed right. Bob, from the same machine, still logs in: his account has no misses, and the IP limit is 20. Decode his new token the same way:

```
{"exp":1797899402,"sub":"bob","iat":1797898502}
```

`exp` is 900 seconds after `iat`. A copied token is now worth 15 minutes, not forever.

### 3.5 Name it: brute force and credential stuffing

- **Brute force:** trying password after password on one account until one works, as you did in 3.2.
- **Credential stuffing:** trying username and password pairs leaked from other sites. It works because people reuse passwords. Its cousin, **password spraying**, tries one common password on many accounts; the per-IP limit catches it.
- The OWASP API Security Top 10 files all three under **Broken Authentication** (API2:2023).

## 4. Notes app example

The limits slow down guessing over the network. But lesson 11.5's `UNION` printed every password, because they're stored as plain text. Lesson 6.2's BCrypt fixes that. Add the bean to `SecurityConfig`:

```java
@Bean
PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
}
```

Then `DemoDataLoader` saves `passwordEncoder.encode("alice-pass")`, `UserController.signUp` saves `passwordEncoder.encode(request.password())`, and `AuthService` compares with `passwordEncoder.matches(request.password(), found.getPassword())` instead of `equals`.

Restart. The `password` column now holds this for alice:

```
$2a$10$SybN5mlMkPh8gv0Q0icUfuP6XU7FiXbxHgL515lDODu/3XPhXpmUS
```

`$2a$` means BCrypt and `10` is its cost: how slow each check is, on purpose. The rest is a random salt plus the hash, so the same password gives a different string every time. Logging in works as before.

**Using server sessions instead of tokens?** The same ideas become settings. By default Boot keeps a session for 30 minutes of inactivity and doesn't mark its cookie `Secure`:

```yaml
server:
  servlet:
    session:
      timeout: 15m
      cookie:
        secure: true        # sent over HTTPS only
        http-only: true     # JavaScript can't read it
        same-site: strict   # not sent along from other sites
```

## 5. Common beginner mistakes

- **Limiting only per IP, or only per account.** Tools spread guesses over many addresses, or try one password on every account. Count both.
- **Saying which part was wrong.** "No such user" next to "wrong password" hands a tool a list of real usernames. Keep one message.
- **Tokens that live for days, or forever.** Minutes are enough; the client logs in again.
- **Trusting an `X-Forwarded-For` header.** Any client can send one. Behind your own proxy, set `server.forward-headers-strategy` instead.
- **Counters in memory on several servers.** Each server counts alone, and a restart forgets. Keep them in a shared store, like Redis, once you run more than one.

## 6. Interview corner

### Q1. How do you protect a login endpoint from password guessing?
- **What it is:** Count failed logins per account and per IP address, and answer `429` with `Retry-After` once a limit is reached.
- **The goal:** Make every guess cost time, so a list of a million passwords becomes useless.
- **Notes app example:** `LoginAttempts.checkAllowed` allows 5 misses per account and 20 per IP in 15 minutes.

### Q2. Why should a JWT expire?
- **What it is:** A signed JWT is valid until its `exp` claim. Without one, it's valid forever.
- **The goal:** Limit how long a stolen token is useful.
- **Notes app example:** `TokenService` sets `expiresAt(now.plus(Duration.ofMinutes(15)))`; the decoded payload now shows `exp`.

### Q3. What does 429 Too Many Requests mean?
- **What it is:** The client sent too many requests; `Retry-After` says how many seconds to wait.
- **The goal:** Tell honest clients when to come back, and slow tools down.
- **Notes app example:** The sixth wrong password for alice gets `429` with `Retry-After: 899`.

## 7. Quick recap

- A login that answers every guess instantly invites brute force and credential stuffing.
- Count misses per account and per IP, check them before the password, and answer `429` with `Retry-After`.
- Tokens need an `exp`; sessions need a timeout and `Secure` cookies.
- Store passwords as BCrypt hashes, never as plain text.
- Automated tools like ARTEX feed leaked passwords to every login they find.

## 8. Next up

The login is guarded, and tokens expire. Next, the Notes API learns to fetch things from the internet, and an attacker borrows that skill. [11.7 Safe calls to other servers (stopping SSRF)](07-safe-external-calls-and-ssrf.md) adds an "import a note from a URL" endpoint and points it at a server nobody outside was meant to reach.
