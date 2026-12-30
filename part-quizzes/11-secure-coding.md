# Part 11 · Secure coding — Part Quiz

Questions for [learning/11-secure-coding](../learning/11-secure-coding). Format: see [README.md](README.md).

## pq11-attack-surface

- type: identification
- lesson: 11.1
- clue: Everything the Notes API answers: every endpoint, HTTP method, parameter, field and built-in URL a tool could try. Deleting a forgotten test endpoint makes it smaller. (two words)
- answer: `attack surface`
- explanation: The habit that keeps it small is "expose only what's needed". The leftover DELETE /notes answered 405 once it was gone.

## pq11-automated-chain

- type: recall
- lesson: 11.1
- question: Why does a mistake that looks harmless on its own matter against an automated tool like ARTEX?
- model_answer: The tool runs recon, secret scanning, credential attacks and API probing as one chain, in minutes. Each
  finding feeds the next step, so a small slip, like a key in a config file, becomes the way in.
- key_points:
  - Tools chain recon, secret scanning, logins and probing
  - Each small finding unlocks the next step
  - Assume every endpoint is tried within minutes

## pq11-hardcoded-secret

- type: identification
- lesson: 11.2
- clue: A password or key typed straight into code or application.yml, so it travels into Git, every clone, the build logs and the jar. (two words)
- answer: `hardcoded secret`
- aliases: `hard-coded secret`
- explanation: Use a ${...} placeholder instead, like ${NOTES_MAIL_API_KEY}, and set the value as an environment variable.

## pq11-heapdump

- type: identification
- lesson: 11.2
- clue: The Actuator endpoint that downloads everything in the app's memory as one file. A single grep on it found the Notes database password. Spring Boot 4 keeps it off by default.
- answer: `heapdump`
- aliases: `/actuator/heapdump`, `heap dump`
- explanation: Expose only health and info over HTTP. With include: health, info, this endpoint answers 404.

## pq11-rotate-leaked-secret

- type: recall
- lesson: 11.2
- question: Why must you replace a key that was committed to Git, even after a later commit deletes the line?
- model_answer: Git keeps the old commit, so the key lives on in the history and in every clone, which is where
  scanners look first. Treat it as public: get a new key from the provider and keep it in an environment variable.
- key_points:
  - The history and every clone still hold the old key
  - Treat it as public and get a new one
  - Keep the new key in an environment variable

## pq11-idor

- type: identification
- lesson: 11.3
- clue: The name for an API that takes a note id from the request and uses it without checking that the caller may touch that note. OWASP calls it Broken Object Level Authorization. (acronym)
- answer: `IDOR`
- aliases: `Insecure Direct Object Reference`
- explanation: Alice read bob's note with GET /notes/2 until getNote loaded it with findByIdAndOwnerId.

## pq11-login-is-not-ownership

- type: recall
- lesson: 11.3
- question: Why isn't anyRequest().authenticated() enough to stop alice from reading bob's note?
- model_answer: It only answers "who are you?". Alice is logged in, so she passes. Every read, update and delete must also
  ask "is this note yours?", with an owner-scoped query like findByIdAndOwnerId or a @PreAuthorize rule on the service.
- key_points:
  - A login says who you are, not whose note it is
  - Every read, update and delete checks ownership
  - Scope the query by owner, or guard with @PreAuthorize

## pq11-404-for-others-notes

- type: recall
- lesson: 11.3
- question: Why does the Notes API answer 404 rather than 403 when alice asks for bob's note?
- model_answer: A 404 looks exactly like a note that doesn't exist, so alice can't even learn that note 2 is there.
  A 403 stops her too, but it admits the note exists. Many teams prefer 404 for reads.
- key_points:
  - 404 hides whether the note exists
  - 403 stops the attack but confirms the note is there

## pq11-mass-assignment

- type: identification
- lesson: 11.4
- clue: The attack where the framework copies every field in a request body onto an object, including ones the client should never set, like id or ownerId. (two words)
- answer: `mass assignment`
- aliases: `over-posting`, `overposting`
- explanation: Take a request DTO with only the fields a client may change, like UpdateNoteRequest with a title and content.

## pq11-fail-on-unknown-properties

- type: identification
- lesson: 11.4
- clue: The Jackson setting under spring.jackson.deserialization that turns an extra JSON field, which Boot would quietly skip, into a clear 400.
- answer: `fail-on-unknown-properties`
- aliases: `spring.jackson.deserialization.fail-on-unknown-properties`
- explanation: Set it to true, and add a HttpMessageNotReadableException handler so the caller gets a clean ProblemDetail.

## pq11-update-id-and-owner

- type: recall
- lesson: 11.4
- question: Where should the id and the owner of a note update come from?
- model_answer: The id from the URL and the owner from the logged-in user, never from the JSON body. Then the ownership
  check and the change always talk about the same note. The body only carries the title and content.
- key_points:
  - The id comes from the URL
  - The owner comes from the login
  - The body holds only the fields a client may change

## pq11-sql-injection

- type: identification
- lesson: 11.5
- clue: The attack where text from the Notes search box changes the structure of a query, because the app glued it into the query string with +. (two words)
- answer: `SQL injection`
- explanation: The search term x' OR 1=1 -- returned bob's note to alice until the search used a derived query.

## pq11-why-parameters

- type: recall
- lesson: 11.5
- question: Why can't a search term like x' OR 1=1 -- change a derived query such as findByOwnerIdAndTitleContainingIgnoreCase?
- model_answer: Spring Data sends the value as a parameter. The database gets the query shape first, like title LIKE ?,
  and the value separately, so the value can never become code. The quote is just a character to look for, and
  the search returns [].
- key_points:
  - The query shape and the values travel separately
  - A value can't change the query, whatever characters it holds
  - @Query with :name parameters is just as safe

## pq11-credential-stuffing

- type: identification
- lesson: 11.6
- clue: Trying username and password pairs leaked from other sites against the Notes login. It works because people reuse passwords. (two words)
- answer: `credential stuffing`
- explanation: Count failed logins per account and per IP address, and answer 429 once a limit is reached.

## pq11-retry-after

- type: identification
- lesson: 11.6
- clue: The response header that comes with 429 Too Many Requests and tells the client how many seconds to wait before trying to log in again.
- answer: `Retry-After`
- explanation: The sixth wrong password for alice got 429 with a wait of 899 seconds: 15 minutes, minus the time the tries took.

## pq11-jwt-expiry

- type: recall
- lesson: 11.6
- question: Why should every JWT the Notes login hands out carry an exp claim?
- model_answer: A signed JWT is valid until its exp. Without one it works forever, so a token copied from a log or a
  shared laptop keeps working until the signing key changes. With expiresAt 15 minutes ahead, a stolen token is
  worth 15 minutes.
- key_points:
  - Without exp, a token never stops working
  - An expiry limits how long a stolen token is useful

## pq11-ssrf

- type: identification
- lesson: 11.7
- clue: The attack where a user makes the Notes server fetch a URL they chose, like http://127.0.0.1:9000/status.txt, and so borrows the server's network access. (acronym)
- answer: `SSRF`
- aliases: `server-side request forgery`, `server side request forgery`
- explanation: The import endpoint returned an internal page as a note until NoteImporter checked the URL first.

## pq11-compare-the-host

- type: recall
- lesson: 11.7
- question: Why does NoteImporter compare uri.getHost() instead of checking the URL string with startsWith?
- model_answer: A string check is easy to fool. raw.githubusercontent.com.evil.example starts with the allowed name but is
  someone else's host. In raw.githubusercontent.com@127.0.0.1:9000, everything before @ is a username and the real
  host is 127.0.0.1. Parsing with URI and comparing the host catches both.
- key_points:
  - startsWith and contains are fooled by look-alike hosts
  - Everything before @ is a username, not the host
  - Parse the URL with URI, then compare the host

## pq11-allowlist-not-blocklist

- type: recall
- lesson: 11.7
- question: Why is a short list of trusted hosts safer than a list of bad addresses to block?
- model_answer: A block list always misses one: the same machine answers to 127.0.0.1, localhost, 0.0.0.0 and [::1].
  An allowlist names the few hosts you trust, so everything else is refused. The private-address check is a
  second layer on top.
- key_points:
  - A block list always misses an address
  - An allowlist refuses everything it doesn't name
  - The private-address check is the second layer

## pq11-log-injection

- type: identification
- lesson: 11.8
- clue: A username holding a line break writes a fake line, like "Login succeeded for admin", into the server log. (two words)
- answer: `log injection`
- explanation: Validate what goes into a log line. A @Pattern on the username turns that request into a 400.

## pq11-include-stacktrace

- type: identification
- lesson: 11.8
- clue: The spring.web.error setting that, set to always, put a 16 KB Java trace into the error body of GET /notes/abc. Boot's default is never.
- answer: `include-stacktrace`
- aliases: `spring.web.error.include-stacktrace`
- explanation: Leave it at the default. If you want traces while you develop, put it in application-dev.yml only.

## pq11-log-only-what-you-need

- type: recall
- lesson: 11.8
- question: Why does AuthService log request.username() instead of the whole LoginRequest?
- model_answer: A record's toString prints every field, so logging the whole request wrote alice's password into the log.
  Logs get copied into tickets, chats and log tools that more people can read. Log only the values you need, and
  mask secrets in toString in case someone logs the record again.
- key_points:
  - A record's toString prints every field, password included
  - More people read logs than the database
  - Log the few values you need; mask secrets in toString

## pq11-dependency-tree

- type: identification
- lesson: 11.9
- clue: The Maven goal that lists every jar the Notes API really ships, direct and transitive, and which dependency pulled each one in.
- answer: `dependency:tree`
- aliases: `mvn dependency:tree`, `./mvnw dependency:tree`
- explanation: With -Dincludes=org.apache.tomcat.embed it showed Tomcat stuck at the old pinned 11.0.22.

## pq11-fail-build-on-cvss

- type: identification
- lesson: 11.9
- clue: The dependency-check-maven setting that stops the build when a known vulnerability scores at or above the number you give it, like 7 out of 10.
- answer: `failBuildOnCVSS`
- explanation: With the old Tomcat pin back in, ./mvnw verify failed. Without it, BUILD SUCCESS.

## pq11-version-pin

- type: recall
- lesson: 11.9
- question: Why is a forgotten tomcat.version line in pom.xml risky?
- model_answer: It overrides the version Spring Boot picked, so Tomcat stays old while each Boot release ships security
  fixes. The pinned 11.0.22 carried 19 known vulnerabilities. Override a version only to get a fix sooner, with a
  comment, and delete it when Boot catches up.
- key_points:
  - The pin freezes Tomcat while Boot ships fixes
  - Boot's own versions are tested together
  - Pin only with a comment, and remove it at the next upgrade
