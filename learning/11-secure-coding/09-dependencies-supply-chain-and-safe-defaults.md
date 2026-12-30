# 11.9 Safe dependencies and secure defaults

> Builds on: [11.8 Safe errors, logs, and security headers](08-error-handling-logging-and-security-headers.md), the [SpringDoc OpenAPI and Swagger UI](../04-common-libraries/04-springdoc-openapi.md) lesson in Part 4, [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md), and [E.2 What is a classpath](../extra/02-what-is-a-classpath.md). This lesson looks at the libraries the Notes API ships, finds one that hands its map to strangers and one full of known holes, and teaches the build to say no.

### Prerequisite check: SpringDoc from Part 4

```bash
grep -c "springdoc-openapi-starter-webmvc-ui" pom.xml
```

If it prints `0`, add the dependency Part 4 used for API docs. Version 3 is the line for Spring Boot 4:

```xml
<dependency>
    <groupId>org.springdoc</groupId>
    <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
    <version>3.2.0</version>
</dependency>
```

## 1. What it is

Your `pom.xml` names about ten dependencies. Maven turns them into well over a hundred jars, because each library brings libraries of its own. Every one of them runs inside the Notes API with the same rights as `NoteService` and the rest of your code.

Each dependency brings two things you didn't write: its **code**, bugs included, and its **defaults**, the endpoints and settings it switches on by itself. Safe dependencies means knowing what you ship, keeping it current, shipping nothing you don't need, and switching off what you don't use.

## 2. Why it matters

In December 2021, a bug in one logging library, Log4j, put a huge share of the world's Java servers at risk over one weekend. Many teams didn't even know they had it: it came in through other libraries.

Automated tools like **ARTEX** work this angle twice. They request well-known paths of popular libraries, like `/v3/api-docs`, `/swagger-ui/index.html` and `/actuator`. And they spot library versions, then look them up in public lists of known vulnerabilities. Your own code can be perfect, and one old jar still lets them in.

## 3. How it works

### 3.1 Exposed: an old pin, and docs open to everyone

Months ago, during an upgrade, someone pinned Tomcat, the web server inside Spring Boot, "until things settle". It never got unpinned:

```xml
<properties>
    <java.version>21</java.version>
    <tomcat.version>11.0.22</tomcat.version>   <!-- overrides the version Spring Boot picked -->
</properties>
```

And so the front-end team could read the API docs without logging in, `SecurityConfig` got the rule from the Part 4 lesson:

```java
.requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
```

See what the build really uses. `dependency:tree` prints every jar and who pulled it in; `-Dincludes` keeps only the ones you name:

```bash
./mvnw dependency:tree -Dincludes=org.apache.tomcat.embed
```

```
[INFO] com.example:demo:jar:0.0.1-SNAPSHOT
[INFO] +- org.springframework.boot:spring-boot-starter-webmvc:jar:4.2.0:compile
[INFO] |  \- org.springframework.boot:spring-boot-starter-tomcat:jar:4.2.0:compile
[INFO] |     \- org.springframework.boot:spring-boot-starter-tomcat-runtime:jar:4.2.0:compile
[INFO] |        +- org.apache.tomcat.embed:tomcat-embed-core:jar:11.0.22:compile
[INFO] |        \- org.apache.tomcat.embed:tomcat-embed-websocket:jar:11.0.22:compile
[INFO] \- org.springframework.boot:spring-boot-starter-validation:jar:4.2.0:compile
[INFO]    \- org.springframework.boot:spring-boot-validation:jar:4.2.0:compile
[INFO]       \- org.apache.tomcat.embed:tomcat-embed-el:jar:11.0.22:compile
```

The same command with `-Dincludes=org.webjars` shows that SpringDoc's `-ui` starter also ships `org.webjars:swagger-ui:jar:5.34.0`: a whole JavaScript web page, inside your jar. Restart the app.

### 3.2 Attack it: read the map, then look up the versions

No token, no login:

```bash
curl -i http://localhost:8080/v3/api-docs
```

```
HTTP/1.1 200
Content-Type: application/json
Content-Length: 3923

{"openapi":"3.1.0","info":{"title":"OpenAPI definition","version":"v0"},"servers":[{"url":"http://localhost:8080","description":"Generated server url"}],"paths":{"/notes/{id}":{"get":{...
```

Four kilobytes describing every endpoint, method, parameter and request field. List just the paths:

```bash
curl -s http://localhost:8080/v3/api-docs | grep -oE '"/[^"]*":' | sort -u
```

```
"/api/auth/login":
"/notes":
"/notes/{id}":
"/notes/import":
"/notes/search":
"/users":
```

That's the recon step from lesson 11.1, done for the attacker, including the login, the URL import and the search box from earlier lessons.

Next, the versions. Do from the inside what attack tools do from the outside, with **OWASP Dependency-Check**. It compares every jar against the public NVD list of known vulnerabilities. Run it once, without adding it to the `pom.xml` yet. The first run downloads that list, so it takes a while:

```bash
./mvnw org.owasp:dependency-check-maven:13.0.0:check
```

```
One or more dependencies were identified with known vulnerabilities in demo:

swagger-ui-5.34.0.jar: swagger-ui-bundle.js (pkg:javascript/DOMPurify@3.4.16) : CVE-2026-116804, CVE-2026-116803, CVE-2026-116802
swagger-ui-5.34.0.jar: swagger-ui-es-bundle.js (pkg:javascript/DOMPurify@3.4.16) : CVE-2026-116804, CVE-2026-116803, CVE-2026-116802
tomcat-embed-core-11.0.22.jar (pkg:maven/org.apache.tomcat.embed/tomcat-embed-core@11.0.22, ...) : CVE-2026-65637, CVE-2026-65905, ...
```

19 known vulnerabilities in the pinned Tomcat, two of them rated 9.8 out of 10. Three more in DOMPurify, a JavaScript library bundled inside Swagger UI. None of it is code you wrote. New ones are published every day, so your list will differ; the full report is `target/dependency-check-report.html`.

### 3.3 Fix it: unpin, ship less, close the docs, let the build check

**1. Delete the `<tomcat.version>` line.** Spring Boot's parent picks versions that are tested together, and each Boot release brings security fixes. Override one only to get a fix sooner, with a comment saying why, and delete it when Boot catches up.

**2. Ship only what production needs.** Production doesn't need the Swagger UI page. The `-api` starter serves the same JSON with no web page. SpringDoc isn't managed by Boot, so keep its version in one property:

```xml
<properties>
    <java.version>21</java.version>
    <springdoc.version>3.2.0</springdoc.version>
</properties>
<!-- in <dependencies>: -->
<dependency>
    <groupId>org.springdoc</groupId>
    <artifactId>springdoc-openapi-starter-webmvc-api</artifactId>
    <version>${springdoc.version}</version>
</dependency>
```

**3. Docs off by default, on in the `dev` profile only** (lesson 2.6). In `application.yml`, set `springdoc.api-docs.enabled: false`; in `application-dev.yml`, set it to `true`. Then delete the `permitAll()` rule for the docs: in dev, you read them with a token.

**4. Let every build check its dependencies.** Add the plugin inside `<build><plugins>`:

```xml
<plugin>
    <groupId>org.owasp</groupId>
    <artifactId>dependency-check-maven</artifactId>
    <version>13.0.0</version>
    <configuration>
        <failBuildOnCVSS>7</failBuildOnCVSS>
        <nvdApiKeyEnvironmentVariable>NVD_API_KEY</nvdApiKeyEnvironmentVariable>
    </configuration>
    <executions>
        <execution>
            <goals><goal>check</goal></goals>
        </execution>
    </executions>
</plugin>
```

`failBuildOnCVSS` stops the build at any known vulnerability scored 7 or more out of 10. The NVD gives out free API keys that make the download much faster; keep yours in the `NVD_API_KEY` environment variable, like every secret since lesson 11.2. Restart the app.

### 3.4 Verify it: re-run the same curl

```bash
curl -i http://localhost:8080/v3/api-docs
```

```
HTTP/1.1 401
WWW-Authenticate: Bearer resource_metadata="http://localhost:8080/.well-known/oauth-protected-resource"
Content-Length: 0
```

No map for strangers. With a token you'd get `404`, because the docs are switched off; in the `dev` profile, a token gets the JSON. Now build:

```bash
./mvnw verify
```

```
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0
[INFO] --- dependency-check:13.0.0:check (default) @ demo ---
[INFO] BUILD SUCCESS
```

`-Dincludes=org.apache.tomcat.embed:tomcat-embed-core` now shows `11.0.27`, Boot 4.2.0's own choice. To see the guard work, put the Tomcat pin back and run `./mvnw verify` again:

```
[ERROR] BUILD FAILURE
[ERROR] One or more dependencies were identified with vulnerabilities that have a CVSS score greater than or equal to '7.0':
[ERROR] tomcat-embed-core-11.0.22.jar (...): CVE-2026-65183(8.1), CVE-2026-66422(8.1), ..., CVE-2026-65637(9.8)
```

Remove the pin again. From now on, an old jar can't reach production without someone deciding so.

### 3.5 Name it: the software supply chain

- **Software supply chain:** everything that goes into your app that you didn't write: libraries, their libraries, build plugins and tools. Attacking it means attacking every app that uses it.
- **CVE:** the public id of one known vulnerability, like `CVE-2026-65637`. **CVSS** scores it from 0 to 10.
- The OWASP Top 10 lists this risk as **Software Supply Chain Failures** (A03:2025).

## 4. Notes app example

Spring Boot's defaults are safe; every lesson in Part 11 found a line that switched one off. Before each release, run one `grep` for all of them:

```bash
grep -rE 'include: "\*"|show-values|include-stacktrace|headers\.disable|permitAll|\.version>' pom.xml src/main
```

```
pom.xml:    <java.version>21</java.version>
pom.xml:    <springdoc.version>3.2.0</springdoc.version>
src/main/java/com/example/demo/security/SecurityConfig.java:                .requestMatchers("/actuator/health").permitAll()
src/main/java/com/example/demo/security/SecurityConfig.java:                .requestMatchers(HttpMethod.POST, "/users", "/api/auth/login").permitAll()
```

Every line left is one you can explain. Here is what each pattern hunts for:

| Pattern | The safe default it breaks | Lesson |
|---|---|---|
| `include: "*"`, `show-values` | Actuator shows only health, with values masked | 11.2 |
| `permitAll` | Every request needs a login | 11.3, 11.9 |
| `include-stacktrace` | Error bodies carry no stack trace | 11.8 |
| `headers.disable` | Spring Security's headers are on | 11.8 |
| `.version>` | Boot picks tested versions | 11.9 |

## 5. Common beginner mistakes

- **Pinning a Boot-managed version and forgetting it.** It stays old while Boot moves on. Add a comment, and delete it at the next upgrade.
- **"It's only a dev tool."** If it's in the jar, it's in production. Ship what production needs.
- **Version ranges like `[3.0,)`.** The build changes under you without a commit. Write exact versions.
- **Suppressing a finding to get a green build.** Read it first. Suppress only a real false positive, with a note why.
- **Adding a library for one small function.** Every dependency is more code to trust and keep current.

## 6. Interview corner

### Q1. How do you find out which libraries your app really uses?
- **What it is:** `./mvnw dependency:tree` lists every jar, direct and transitive, and who pulled it in.
- **The goal:** Know what you ship before an attacker does.
- **Notes app example:** `-Dincludes=org.apache.tomcat.embed` showed Tomcat stuck at the pinned `11.0.22`.

### Q2. How do you keep known vulnerabilities out of your builds?
- **What it is:** A scanner like OWASP Dependency-Check in the build, with a `failBuildOnCVSS` threshold.
- **The goal:** An old, vulnerable jar stops the build instead of reaching production.
- **Notes app example:** With the Tomcat pin, `./mvnw verify` failed on CVEs up to 9.8; without it, `BUILD SUCCESS`.

### Q3. Should API docs be public in production?
- **What it is:** They list every endpoint and field: a free map for recon.
- **The goal:** Docs for the team, not for strangers.
- **Notes app example:** `springdoc.api-docs.enabled: false` by default, `true` in `application-dev.yml`; `/v3/api-docs` answers `401`.

## 7. Quick recap

- Most of the code you ship isn't yours; `dependency:tree` shows all of it.
- A forgotten version pin froze Tomcat with 19 known vulnerabilities; Boot's own version had none rated 7 or more.
- Ship only what production needs, and switch library defaults like public API docs off.
- `dependency-check-maven` with `failBuildOnCVSS` makes the build refuse known holes.
- Automated tools like ARTEX probe well-known library paths and look up versions.

## 8. Next up

That's the end of Part 11. You've attacked the Notes API nine ways and closed each hole with code you can test. Take the **Part 11 Quiz**, the row right after this lesson, to check what stuck. The Identification quiz in Practice mode has Part 11 terms too.

Then move on to Part 12, where 12.1 puts the Notes app under real traffic on purpose. **Continue to next part** on the quiz opens it.
