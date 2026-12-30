# 11.2 Keep secrets and internals out of sight

> Builds on: [11.1 Security basics: see how an API gets exposed](01-security-basics-and-automated-attacks.md), [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md) for `${...}` placeholders, and [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md). This lesson adds Actuator to the Notes API, opens it too wide on purpose, and reads secrets straight out of it with curl.

### Prerequisite check: the Actuator starter

Check whether your `pom.xml` already has Actuator:

```bash
grep -c "spring-boot-starter-actuator" pom.xml
```

If it prints `0`, add this inside `<dependencies>`, then restart the app:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
```

Check that the health endpoint answers:

```bash
curl -s http://localhost:8080/actuator/health
```

```
{"groups":["liveness","readiness"],"status":"UP"}
```

## 1. What it is

A **secret** is any value that gives power to whoever holds it: a database password, an API key, a signing key. **Internals** are details about how the app is built: its URLs, its settings, its memory.

Both leak in two everyday ways. Someone types a secret straight into `application.yml`, and someone opens Actuator's endpoints wide while debugging:

```yaml
notes:
  mail:
    api-key: demo-mail-key-7f3a9c     # typed in "just for now"
management:
  endpoints:
    web:
      exposure:
        include: "*"                  # "let's see everything"
```

## 2. Why it matters

A secret in a file ends up in Git, in every copy of the repository, in build logs and in the jar. An open Actuator hands the same secrets to anyone who can reach the port.

This is the second step of the chain from lesson 11.1. An automated tool like **ARTEX** scans public repositories for keys, then asks every host it finds for well-known paths like `/actuator/env` and `/actuator/heapdump`. Finding one open endpoint takes a single request. The key it finds feeds the next step: logging in as you.

## 3. How it works

### 3.1 Exposed: secrets in the file and Actuator wide open

The Notes API now sends reminder emails, so a small `MailClient` bean needs the mail provider's key:

```java
@Component
public class MailClient {

    private final String apiKey;

    public MailClient(@Value("${notes.mail.api-key}") String apiKey) {
        this.apiKey = apiKey;
    }
}
```

Your teammate's `application.yml`. The database password and the key are typed in directly:

```yaml
spring:
  datasource:
    url: jdbc:h2:mem:notes
    username: sa
    password: notes-db-pass-2026
notes:
  mail:
    api-key: demo-mail-key-7f3a9c
```

And below it, the debugging settings that never got removed:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: "*"
  endpoint:
    env:
      show-values: always
    heapdump:
      access: unrestricted
```

- `include: "*"` publishes every Actuator endpoint over HTTP.
- `show-values: always` turns off the masking that normally hides values in `env` as `******`.
- `access: unrestricted` switches on the heap dump. Spring Boot 4 keeps it off by default; someone switched it on to chase a memory problem.

Restart the app.

### 3.2 Attack it: read the secrets with curl

Ask Actuator for one property by name:

```bash
curl -i http://localhost:8080/actuator/env/notes.mail.api-key
```

```
HTTP/1.1 200
Content-Type: application/vnd.spring-boot.actuator.v3+json

{"activeProfiles":[],"defaultProfiles":["default"],"property":{"source":"Config resource 'class path resource [application.yml]' via location 'optional:classpath:/'","value":"demo-mail-key-7f3a9c"},"propertySources":[...]}
```

The key, in plain text, with no login. `spring.datasource.password` works the same way. Next, the map of every URL the app answers, which is exactly what recon wants:

```bash
curl -s http://localhost:8080/actuator/mappings | grep -o '"patterns":\["[^]]*\]' | sort -u
```

```
"patterns":["/actuator"]
"patterns":["/actuator/env"]
"patterns":["/actuator/heapdump"]
"patterns":["/actuator/mappings"]
"patterns":["/error"]
"patterns":["/notes"]
"patterns":["/notes/{id}"]
```

(Shortened: the real list has every Actuator endpoint.) Last, download the app's whole memory and search it:

```bash
curl -s -o heap.hprof http://localhost:8080/actuator/heapdump
grep -a -o 'notes-db-pass-[0-9]*' heap.hprof | head -1
rm heap.hprof
```

```
notes-db-pass-2026
```

The dump was 58 MB of everything the app held: passwords, keys, and every `Note` it had loaded from the database.

### 3.3 Fix it: secrets in environment variables, Actuator closed

**1. Replace each secret with a placeholder.** Lesson 2.6 showed `${...}`. Spring fills it in from an environment variable when the app starts:

```yaml
spring:
  datasource:
    url: jdbc:h2:mem:notes
    username: sa
    password: ${NOTES_DB_PASSWORD}
notes:
  mail:
    api-key: ${NOTES_MAIL_API_KEY}
```

**2. Expose only health and info.** Replace the whole `management` block. With `show-values` and `access` gone, Boot's safe defaults come back:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health, info
```

**3. Set the variables, then start the app in the same terminal.** On a server, the platform sets them for you:

```bash
export NOTES_DB_PASSWORD='a-long-random-value'
export NOTES_MAIL_API_KEY='the-key-from-your-mail-provider'
./mvnw spring-boot:run
```

**4. Change the leaked values.** The old password and key are still in Git history, so treat them as public. Ask the mail provider for a new key, and pick a new database password.

### 3.4 Verify it: re-run the same curl

```bash
curl -i http://localhost:8080/actuator/env/notes.mail.api-key
```

```
HTTP/1.1 404
Content-Type: application/json

{"timestamp":"2026-12-22T09:31:07.309Z","status":404,"error":"Not Found","path":"/actuator/env/notes.mail.api-key"}
```

`/actuator/mappings` and `/actuator/heapdump` now answer `404` too, while `/actuator/health` still says `{"groups":["liveness","readiness"],"status":"UP"}`. Forget an `export`, and startup stops instead of running with a blank key:

```
Could not resolve placeholder 'NOTES_MAIL_API_KEY' in value "${NOTES_MAIL_API_KEY}" <-- "${notes.mail.api-key}"
```

### 3.5 Name it: hardcoded secrets and security misconfiguration

- **Hardcoded secret:** a credential typed into code or config, so it travels everywhere the code goes.
- **Security misconfiguration:** a setting that weakens the app, like `include: "*"`. It's API8:2023 in the OWASP API Security Top 10.
- **Secret rotation:** replacing a leaked secret with a new one. Deleting the line doesn't help; Git remembers.

## 4. Notes app example

Check the Notes repository for secrets before every push. Only placeholders should come back:

```bash
git grep -n -i -E "password|api-key|secret" -- '*.yml' '*.properties'
```

```
src/main/resources/application.yml:5:    password: ${NOTES_DB_PASSWORD}
src/main/resources/application.yml:8:    api-key: ${NOTES_MAIL_API_KEY}
```

And check the history, which is where scanners look first:

```bash
git log -p -S 'demo-mail-key' --oneline
```

If that prints a commit, the key was published, even if a later commit removed it. Rotate it.

For more room, lesson 6.4 showed a separate management port. With `management.server.port: 8081` and `management.server.address: 127.0.0.1`, Actuator only answers on the machine itself.

## 5. Common beginner mistakes

- **"It's only the dev password."** Dev values get reused, and they teach attackers your naming pattern.
- **A fallback for a secret**, like `${NOTES_MAIL_API_KEY:demo-key}`. Now the app starts happily with a known key.
- **Assuming every missing variable stops startup.** It fails fast where code reads the value, like `MailClient`. A blank `${...}` in `spring.datasource` is passed on as plain text, so add a check for those too.
- **Deleting the secret but not rotating it.** It's still in the history and in every clone.
- **`include: "*"` on the public port.** `env`, `heapdump`, `configprops` and `mappings` are a gift to recon.

## 6. Interview corner

### Q1. Where should secrets live in a Spring Boot app?
- **What it is:** Outside the code and config files: environment variables or a secrets manager, read through `${...}` placeholders.
- **The goal:** The same jar runs anywhere, and the repository holds nothing worth stealing.
- **Notes app example:** `api-key: ${NOTES_MAIL_API_KEY}` in `application.yml`; the value is exported before `./mvnw spring-boot:run`.

### Q2. Which Actuator endpoints are safe to expose publicly?
- **What it is:** Usually only `health`, and `info` if it holds nothing sensitive. The rest describe or dump the app's insides.
- **The goal:** Give monitoring what it needs and nothing more.
- **Notes app example:** `include: health, info`; `/actuator/env` and `/actuator/heapdump` answer `404`.

### Q3. Why is a heap dump so dangerous?
- **What it is:** A file with everything in the app's memory at that moment.
- **The goal:** Never let it leave the server; Spring Boot 4 even turns the endpoint off by default.
- **Notes app example:** One `grep` on the 58 MB dump found the database password.

## 7. Quick recap

- Secrets go in environment variables, read with `${...}`; never type them into files.
- A secret that reached Git is public: rotate it.
- Expose only `health` and `info`; `env`, `mappings` and `heapdump` leak secrets and internals.
- Automated tools like ARTEX try `/actuator/...` on every host they find.
- Verify with the same curl: `/actuator/env/...` now answers `404`.

## 8. Next up

Nothing leaks from the config any more, but anyone can still read any note. [11.3 Check who owns the data (stopping IDOR)](03-ownership-checks-and-idor.md) adds logins with Spring Security, then shows that a login alone doesn't stop one user from reading another user's note.
