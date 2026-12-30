# Part 11 · Secure coding

Identification items for [learning/11-secure-coding](../learning/11-secure-coding). Format: see [README.md](README.md).

## attack-surface

- lesson: 11.1
- answer: `attack surface`
- v1: Everything an API answers: every endpoint, HTTP method, parameter, field, header and built-in URL that someone could try.
- v2: A test-only DELETE /notes endpoint shipped to production. Deleting it makes this smaller. What is it called? (two words)
- explanation: The smaller it is, the less an automated tool can find. Expose only what the features need.

## secret-rotation

- lesson: 11.2
- answer: `secret rotation`
- v1: Replacing a leaked password or key with a brand-new one, because deleting the line from a file doesn't remove it from Git history.
- v2: A later commit removed the Notes mail key from application.yml, but git log -p -S still finds it. Which two-word practice says to get a new key from the provider?
- explanation: A secret that reached Git is public. Deleting the line doesn't help; Git remembers.

## idor

- lesson: 11.3
- answer: `IDOR`
- aliases: `Insecure Direct Object Reference`
- v1: An API takes an object's id straight from the request and uses it without checking that the caller may access that object. (acronym)
- v2: Alice is logged in, changes /notes/1 to /notes/2 in the URL, and gets bob's private note back. Which flaw is that? (acronym)
- explanation: A login answers "who are you?"; an ownership check answers "is this yours?". Use findByIdAndOwnerId or a @PreAuthorize rule.

## mass-assignment

- lesson: 11.4
- answer: `mass assignment`
- aliases: `over-posting`, `overposting`
- v1: The framework copies every field in a request body onto an object, including fields the client should never set. (two words)
- v2: Bob sends PUT /notes/2 with "id": 1 and "ownerId": 2 in the body, and alice's note becomes his. Which attack worked? (two words)
- explanation: A strict request DTO has no id or ownerId to fill, and fail-on-unknown-properties turns the extra fields into a 400.

## sql-injection

- lesson: 11.5
- answer: `SQL injection`
- v1: User input changes the structure of a database query because the app built the query by joining strings. (two words)
- v2: The term x' OR 1=1 -- in GET /notes/search?q= returns every user's notes, not just alice's. Which attack is that? (two words)
- explanation: Derived queries and @Query with :name parameters send values separately from the query, so a value can never become code.

## credential-stuffing

- lesson: 11.6
- answer: `credential stuffing`
- v1: Trying username and password pairs leaked from other sites, hoping people reused them. (two words)
- v2: A tool feeds a list of leaked logins from another website to POST /api/auth/login, one pair at a time. What is that attack called? (two words)
- explanation: Count failed logins per account and per IP address, and answer 429 with a wait time once a limit is reached.

## retry-after

- lesson: 11.6
- answer: `Retry-After`
- v1: The response header that tells a client how many seconds to wait before it sends the request again.
- v2: The sixth wrong password for alice gets 429 Too Many Requests. Which header in that response says 899 seconds?
- explanation: GlobalExceptionHandler adds it with a ResponseEntity, using the wait time from TooManyLoginAttemptsException.

## ssrf

- lesson: 11.7
- answer: `SSRF`
- aliases: `server-side request forgery`, `server side request forgery`
- v1: An attacker makes your server send a request to a URL of their choosing, often one inside the private network. (acronym)
- v2: POST /notes/import with http://127.0.0.1:9000/status.txt saves an internal-only page as alice's note. Which attack is that? (acronym)
- explanation: Parse the URL with URI, allow only https and known hosts, and refuse hosts that resolve to private addresses.

## log-injection

- lesson: 11.8
- answer: `log injection`
- v1: User input with a line break in it writes fake lines into the application's log. (two words)
- v2: A login request with a username holding \n adds a line saying "Login succeeded for admin" that the app never wrote. Which attack is that? (two words)
- explanation: Validate what reaches a log line: a @Pattern on the username turns the request into a 400 before anything is logged.

## dependency-tree

- lesson: 11.9
- answer: `dependency:tree`
- aliases: `mvn dependency:tree`, `./mvnw dependency:tree`
- v1: The Maven goal that prints every jar a build uses, direct and transitive, and which dependency pulled each one in.
- v2: You want to see which Tomcat version the Notes API really ships, and why. Which goal do you run with ./mvnw and -Dincludes=org.apache.tomcat.embed?
- explanation: Know what you ship before an attacker does. Most of the code in the jar isn't yours.

## software-supply-chain

- lesson: 11.9
- answer: `software supply chain`
- aliases: `supply chain`
- v1: Everything that goes into your app that you didn't write: libraries, their libraries, build plugins and tools. (three words)
- v2: A pinned Tomcat and a JavaScript library bundled inside Swagger UI bring known vulnerabilities into the Notes jar. Which risk area covers that? (three words)
- explanation: OWASP Dependency-Check with failBuildOnCVSS makes the build refuse jars with known holes.
