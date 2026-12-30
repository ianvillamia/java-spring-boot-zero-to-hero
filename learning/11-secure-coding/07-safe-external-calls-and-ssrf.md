# 11.7 Safe calls to other servers (stopping SSRF)

> Builds on: [11.6 Safe logins: tokens, sessions, and rate limiting](06-auth-sessions-jwt-and-rate-limiting.md), [8.5 Spring Cloud](../08-senior/05-spring-cloud.md) for `RestClient`, and [9.7 Parameterized tests](../09-testing/07-parameterized-tests.md). This lesson lets the Notes API fetch a note from a URL, then points that URL at a server only the Notes machine can reach.

### Prerequisite check: jwebserver

The JDK ships a tiny web server, `jwebserver`. It plays the part of an internal service in this lesson. Check that you have it:

```bash
jwebserver --version
```

```
jwebserver 21.0.13.1
```

## 1. What it is

Some features make **your server** call a URL: import a note from a link, show a link preview, send a webhook. The URL comes from the user, but the request goes out from the server, with the server's network access.

That access is the problem. A server can usually reach things a user can't: its own `127.0.0.1`, databases and admin tools on the private network, and the cloud's settings service. If the app fetches any URL it's given, every user can borrow that reach:

```java
public String fetch(String url) {
    return restClient.get().uri(url).retrieve().body(String.class);   // any URL at all
}
```

## 2. Why it matters

Private addresses feel safe because nothing outside can connect to them. A server that fetches URLs on request breaks that wall from the inside: the request to `127.0.0.1` really does come from `127.0.0.1`.

Automated tools like **ARTEX** look for any parameter that holds a URL: `url`, `link`, `callback`, `image`. They point it at `127.0.0.1`, private ranges such as `10.0.0.0/8`, and the cloud settings address `169.254.169.254`, which can hand out access keys. Then they read what comes back, or time how long the answer takes.

## 3. How it works

### 3.1 Exposed: an import that fetches any URL

The Notes API gets an "import a note from a URL" feature. A `NoteImporter` in the `note` package downloads the text with `RestClient`, the HTTP client from lesson 8.5:

```java
@Component
public class NoteImporter {

    private final RestClient restClient = RestClient.create();

    public String fetch(String url) {
        return restClient.get().uri(url).retrieve().body(String.class);
    }
}
```

`NoteService` saves whatever comes back as a new note for the caller:

```java
@Transactional
public NoteResponse importNote(ImportNoteRequest request, String username) {
    String text = noteImporter.fetch(request.url());
    Note note = new Note("Imported note", text, userId(username));
    return NoteResponse.from(noteRepository.save(note));
}
```

`ImportNoteRequest` is a record with one field, `@NotBlank String url`. `NoteController` maps the method to `POST /notes/import` with `@ResponseStatus(HttpStatus.CREATED)`. Restart the app.

Now the internal service. In a third terminal, put a harmless file in a folder and serve it on port 9000. `jwebserver` listens only on `127.0.0.1`, so nothing outside your machine can reach it:

```bash
mkdir -p /tmp/notes-internal
echo "INTERNAL ONLY. Admin console for the Notes servers. Nightly database backup at 02:00." > /tmp/notes-internal/status.txt
jwebserver -p 9000 -d /tmp/notes-internal
```

Last, log in as alice and keep the token in `TOKEN`. `sed` cuts the token out of the JSON. Tokens last 15 minutes now, so run this again whenever you get a `401`:

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/auth/login -H "Content-Type: application/json" \
  -d '{"username": "alice", "password": "alice-pass"}' | sed -E 's/.*"token":"([^"]+)".*/\1/')
```

### 3.2 Attack it: make the Notes server read an internal page

Ask the import to fetch the internal file:

```bash
curl -i -X POST http://localhost:8080/notes/import -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"url": "http://127.0.0.1:9000/status.txt"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"id":3,"title":"Imported note","content":"INTERNAL ONLY. Admin console for the Notes servers. Nightly database backup at 02:00.\n","createdAt":"2026-12-22T00:19:35.126955Z"}
```

The page lives on a server alice can't reach, yet she now has it as a note. The `jwebserver` terminal shows who asked: the Notes server, from inside.

```
127.0.0.1 - - [22/Dec/2026:08:19:35 +0800] "GET /status.txt HTTP/1.1" 200 -
```

Two more probes. The folder itself, `"url": "http://127.0.0.1:9000/"`, comes back as a note holding the directory listing, `status.txt` and a `backups/` folder. A closed port, `"url": "http://127.0.0.1:5999/"`, answers `500` instead of `201`. Comparing the two tells a tool which ports are open: a map of the private network.

### 3.3 Fix it: an allowlist, and no private addresses

**1. Accept only known hosts, over HTTPS.** Parse the URL with `java.net.URI` and compare the parts, never the whole string:

```java
private static final Set<String> ALLOWED_HOSTS = Set.of("raw.githubusercontent.com");

public String fetch(String url) {
    URI uri = checkAllowed(url);
    return restClient.get().uri(uri).retrieve().body(String.class);
}
```

**2. Check where the host really points.** A name on the list could still resolve to a private address, so look it up and refuse private ones:

```java
private URI checkAllowed(String url) {
    try {
        URI uri = new URI(url);
        if (!"https".equals(uri.getScheme()) || !ALLOWED_HOSTS.contains(uri.getHost())) {
            throw new UrlNotAllowedException();
        }
        for (InetAddress address : InetAddress.getAllByName(uri.getHost())) {
            if (isPrivate(address)) throw new UrlNotAllowedException();
        }
        return uri;
    } catch (URISyntaxException | UnknownHostException e) {
        throw new UrlNotAllowedException();
    }
}
```

`InetAddress` already knows the private ranges: loopback (`127.0.0.1`), site-local (`10.x`, `172.16.x` to `172.31.x`, `192.168.x`), link-local (`169.254.x`) and "any" (`0.0.0.0`):

```java
private boolean isPrivate(InetAddress address) {
    return address.isLoopbackAddress() || address.isSiteLocalAddress()
            || address.isLinkLocalAddress() || address.isAnyLocalAddress();
}
```

**3. Answer `400`.** `UrlNotAllowedException` is a plain `RuntimeException`. Map it in `GlobalExceptionHandler`, as in lesson 11.4:

```java
@ExceptionHandler(UrlNotAllowedException.class)
public ProblemDetail handleUrlNotAllowed(UrlNotAllowedException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST, "Notes can only be imported from https://raw.githubusercontent.com");
    problem.setTitle("URL not allowed");
    return problem;
}
```

Restart the app, and refresh `TOKEN`.

### 3.4 Verify it: re-run the same curl

```bash
curl -i -X POST http://localhost:8080/notes/import -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"url": "http://127.0.0.1:9000/status.txt"}'
```

```
HTTP/1.1 400
Content-Type: application/problem+json

{"detail":"Notes can only be imported from https://raw.githubusercontent.com","status":400,"title":"URL not allowed"}
```

Look at the `jwebserver` terminal: no new line. The Notes server never even connected. The folder and the closed port both get the same `400` now, so there's nothing left to compare. A URL on `https://raw.githubusercontent.com` still passes the check.

### 3.5 Name it: SSRF

You just ran a **server-side request forgery**, or **SSRF**: the attacker makes your server send a request it chose, to a place it chose. The answer, or how long it takes, leaks what sits behind your firewall.

- The OWASP API Security Top 10 lists it as **Server Side Request Forgery** (API7:2023).
- On cloud servers, the classic target is `http://169.254.169.254/`, which can return the server's access keys.
- An **allowlist** names what's allowed. A blocklist of "bad" addresses always misses one; that's why the private-address check is the second layer, not the first.

## 4. Notes app example

Lock the fix in with a parameterized test (lesson 9.7). It needs no network and no Spring, because every URL is refused before anything is fetched:

```java
class NoteImporterTest {

    private final NoteImporter importer = new NoteImporter();

    @ParameterizedTest
    @ValueSource(strings = {
            "http://127.0.0.1:9000/status.txt",
            "https://169.254.169.254/latest/meta-data/",
            "file:///etc/passwd",
            "https://raw.githubusercontent.com.evil.example/notes.txt",
            "https://raw.githubusercontent.com@127.0.0.1:9000/status.txt"})
    void refusesUrlsOutsideTheAllowlist(String url) {
        assertThatThrownBy(() -> importer.fetch(url)).isInstanceOf(UrlNotAllowedException.class);
    }
}
```

```
Tests run: 5, Failures: 0, Errors: 0, Skipped: 0
```

The last two cases are classic tricks. `raw.githubusercontent.com.evil.example` starts with the allowed name but is someone else's host. In `raw.githubusercontent.com@127.0.0.1:9000`, everything before `@` is a username, and the real host is `127.0.0.1`. Comparing `uri.getHost()`, not the raw string, catches both.

## 5. Common beginner mistakes

- **Checking the URL with `startsWith` or `contains`.** Both tricks above walk straight past it. Parse it, then compare the host.
- **A blocklist of bad addresses.** The same machine also answers to `localhost`, `0.0.0.0` and `[::1]`, and a list always misses one. Name the hosts you trust instead.
- **Following redirects.** An allowed host can answer "go to `127.0.0.1`". The default `RestClient` here didn't follow redirects; if you turn that on, check every hop.
- **Showing the fetched error to the user.** Different errors for open and closed ports draw the map for the attacker. Return one message.
- **No timeouts.** A slow internal server can hold your threads. Set connect and read timeouts, as lesson 8.5 said.

## 6. Interview corner

### Q1. What is SSRF?
- **What it is:** Server-side request forgery: the attacker makes your server send a request to a URL of their choosing, often an internal one.
- **The goal:** User input decides **what** to fetch only within limits the server sets.
- **Notes app example:** `POST /notes/import` with `http://127.0.0.1:9000/status.txt` returned an internal page until `NoteImporter` checked the URL.

### Q2. How do you stop SSRF?
- **What it is:** An allowlist of schemes and hosts, plus a check that the host doesn't resolve to a private address.
- **The goal:** Only places you chose can be reached, whatever the user sends.
- **Notes app example:** `ALLOWED_HOSTS` holds `raw.githubusercontent.com`; `isPrivate` refuses loopback, site-local and link-local addresses.

### Q3. Why is 169.254.169.254 a favourite SSRF target?
- **What it is:** It's the cloud settings address on many platforms, reachable only from the server itself.
- **The goal:** Block link-local addresses, so a fetch can't read the server's access keys.
- **Notes app example:** `https://169.254.169.254/latest/meta-data/` is one of the cases in `NoteImporterTest`.

## 7. Quick recap

- A server that fetches user-supplied URLs lends its network access to every user.
- Probes read internal pages, list folders, and map open ports from `201` vs `500`.
- Fix: parse with `URI`, allow only `https` and known hosts, refuse private addresses, answer one `400`.
- Test the refusals with a parameterized test; it runs without a network.
- Automated tools like ARTEX try `127.0.0.1` and `169.254.169.254` in every URL parameter.

## 8. Next up

Did you spot the `500` for the closed port? Errors talk, and so do logs and headers. [11.8 Safe errors, logs, and security headers](08-error-handling-logging-and-security-headers.md) turns on a debugging setting that prints Java stack traces to anyone, then quiets the errors, cleans the logs and adds Spring Security's headers.
