# 11.1 Security basics: see how an API gets exposed

> Builds on: [3.10 Layered architecture and how Part 3 connects](../03-fundamentals/10-layered-architecture-and-how-it-all-connects.md), where you traced one `POST /notes` through the whole Notes API, and [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md). Part 11 takes that same Notes API, attacks it with curl one mistake at a time, and fixes each mistake right after.

### Prerequisites check

Before any attack, check your tools. Run these in a terminal:

```bash
java -version          # must say 21
./mvnw -v              # or: mvn -v, if your project has no wrapper
curl --version
```

You should see something like this. Your exact numbers may differ; the first line must say `21`:

```
openjdk version "21.0.13.1" 2026-11-17 LTS
Apache Maven 3.10.1 (3afd8084b5629f80b97750906a719879ed4cd283)
curl 8.7.1 (x86_64-apple-darwin26.0) libcurl/8.7.1 (SecureTransport) LibreSSL/3.3.6
```

Now start the Notes API in a second terminal, from your project folder, and leave it running:

```bash
./mvnw spring-boot:run
```

Back in the first terminal, check that it answers on port 8080:

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 200
Content-Type: application/json

[]
```

- **`java -version` says 17 or lower?** Install a Java 21 JDK and point `JAVA_HOME` at it. The course uses Java 21 everywhere.
- **`Connection refused`?** The app isn't running, or it runs on another port. Look at the second terminal for `Tomcat started on port 8080`.
- **A `404` instead of `200`?** Your controller isn't on `/notes`. Lesson [3.3](../03-fundamentals/03-controller-layer.md) sets it up.

Outputs in Part 11 show the status line, the headers that matter, and the body. curl prints a few more headers, like `Date`.

## 1. What it is

An API is **exposed** when it answers a request it shouldn't: someone else's data, a change nobody approved, or details about its own insides. Nobody ships that on purpose. It slips in through small, ordinary shortcuts, like this one in `NoteController`:

```java
@DeleteMapping                    // added to wipe test data, never removed
public void deleteAll() {
    noteService.deleteAll();
}
```

Part 11 builds four habits that stop most of these mistakes:

1. **Never trust input.** Every id, field and URL in a request may be crafted by an attacker.
2. **Check ownership.** Being logged in is not the same as being allowed to touch this note.
3. **Hide secrets.** Passwords, keys and internal details never reach a response, a log or Git.
4. **Expose only what's needed.** Every endpoint, field and setting you add is something to attack.

## 2. Why it matters

Attackers don't test APIs by hand any more. Automated AI attack tools, such as **ARTEX**, run the whole job for them and chain small findings together in minutes:

1. **Recon:** collect every URL the API answers, then try each HTTP method on each path.
2. **Secret scanning:** search public repositories, config files and error pages for passwords and keys.
3. **Credential attacks:** try leaked or common passwords against every login.
4. **API probing:** change ids, add extra fields and send odd values, then compare the answers.

Each step feeds the next. A leaked key from step 2 unlocks step 3; a login from step 3 opens step 4. A mistake you'd call harmless on its own becomes one link in a chain. Against ARTEX, the leftover `DELETE /notes` above takes one request to find and one to use.

## 3. How it works

### 3.1 Exposed: a leftover delete-everything endpoint

Start from your Notes API from Part 3. It has four endpoints: `GET /notes`, `GET /notes/{id}`, `POST /notes` and `DELETE /notes/{id}`. If yours only has `POST /notes`, add the other three the same way.

While testing, a teammate added one more endpoint to wipe the database between test runs. It went to production with everything else:

```java
// NoteController
@DeleteMapping
public void deleteAll() {
    noteService.deleteAll();
}

// NoteService
@Transactional
public void deleteAll() {
    noteRepository.deleteAll();
}
```

Restart the app, then create two notes so there's something to lose:

```bash
curl -s -X POST http://localhost:8080/notes -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs, bread"}'
curl -s -X POST http://localhost:8080/notes -H "Content-Type: application/json" \
  -d '{"title": "Weekend plans", "content": "Hike on Saturday"}'
```

### 3.2 Attack it: one request wipes every note

An attack tool tries `DELETE` on every path it finds. So do you:

```bash
curl -i -X DELETE http://localhost:8080/notes
```

```
HTTP/1.1 200
Content-Length: 0
```

No login, no question, no error. Now list the notes:

```bash
curl -s http://localhost:8080/notes
```

```
[]
```

Every note is gone. While you're probing, notice two more things. `GET /notes/1` returns any note to anyone, and nothing asks who you are. Those wait for lesson 11.3.

### 3.3 Fix it: delete the endpoint

The safest code is code that isn't there. Remove `deleteAll` from `NoteController` and from `NoteService`. If you really need to reset data in tests, do it inside the test (Part 9 shows how), never through a public URL.

Restart the app, so the old endpoint is really gone.

### 3.4 Verify it: re-run the same curl

```bash
curl -i -X DELETE http://localhost:8080/notes
```

```
HTTP/1.1 405
Allow: POST, GET
Content-Type: application/json

{"timestamp":"2026-12-22T09:14:03.118Z","status":405,"error":"Method Not Allowed","path":"/notes"}
```

`405 Method Not Allowed` means the path exists, but not with this method. The `Allow` header lists what's left: `POST` and `GET`. Deleting one note with `DELETE /notes/{id}` still works, so the API lost nothing it needed.

### 3.5 Name it: attack surface and forgotten endpoints

Now that you've seen it, here are the words for it:

- **Attack surface:** everything an API answers. Every endpoint, parameter, field and setting is part of it.
- **Improper inventory management:** the OWASP API Security Top 10 name for forgotten, test or debug endpoints still running in production (API9:2023).

The habit is simple: **expose only what's needed**. The smaller the surface, the less an automated tool can find.

### 3.6 How the four habits map to Part 11

| Habit | Where it lives in the Notes API | Lessons |
|---|---|---|
| Never trust input | Request DTOs, `@Valid`, queries, URLs, JSON | 11.4, 11.5, 11.7 |
| Check ownership | `NoteService`, before it reads or changes a note | 11.3 |
| Hide secrets | `application.yml`, passwords, tokens, logs, error bodies | 11.2, 11.6, 11.8 |
| Expose only what's needed | `NoteController`, built-in endpoints, headers, docs, libraries | 11.1, 11.2, 11.8, 11.9 |

## 4. Notes app example

Before each release, run a two-minute exposure review on the Notes API. Each question points at one class:

| Question | Look at | A red flag |
|---|---|---|
| Does every endpoint have a real user? | `NoteController` | A method added "just for testing" |
| Does every request body have a DTO? | `CreateNoteRequest`, `NoteResponse` | An `@Entity` as a parameter or return type |
| Does every read check whose note it is? | `NoteService` | `findById(id)` with nothing else |
| Is anything secret typed into a file? | `application.yml` | A real password or key in plain text |

Then probe it the way a tool would. This loop tries four methods on the collection URL and prints each status code:

```bash
for method in GET POST PUT DELETE; do
  curl -s -o /dev/null -w "$method /notes -> %{http_code}\n" -X $method http://localhost:8080/notes
done
```

Any code you can't explain is worth a look. After the fix, `DELETE /notes` answers `405`.

## 5. Common beginner mistakes

- **"It's only for testing."** Test helpers in `src/main` ship to production. Keep them in `src/test`.
- **Thinking an unlinked URL is hidden.** Tools guess paths and try every method. Nothing is hidden just because no button points at it.
- **Relying on the front end.** Hiding a button in the web page doesn't stop a curl. The API must refuse on its own.
- **Fixing only the request you tried.** If one debug endpoint slipped through, search for others: `grep -rn "Mapping" src/main/java`.
- **Treating a 405 or 404 as a bug to silence.** They're the API correctly saying no.

## 6. Interview corner

### Q1. What does "attack surface" mean for a REST API?
- **What it is:** Everything the API answers: endpoints, methods, parameters, fields, headers and built-in endpoints.
- **The goal:** Keep it as small as the features need, so there's less to find and less to break.
- **Notes app example:** Removing the test-only `DELETE /notes` shrank the surface; the same request now gets `405`.

### Q2. Why do automated attack tools find small mistakes so fast?
- **What it is:** Tools like ARTEX run recon, secret scanning, credential attacks and API probing in one chain, with no human in the loop.
- **The goal:** Assume every endpoint and setting will be tried within minutes of going live.
- **Notes app example:** A tool tries `DELETE` on `/notes` as part of recon. One request found it; one more used it.

### Q3. Name four everyday security habits for a Spring Boot API.
- **What it is:** Never trust input, check ownership, hide secrets, expose only what's needed.
- **The goal:** Stop whole families of attacks with a few rules every developer can follow.
- **Notes app example:** DTOs and `@Valid` for input, owner checks in `NoteService`, secrets outside `application.yml`, no leftover endpoints.

## 7. Quick recap

- An API is exposed when it answers something it shouldn't; small shortcuts cause it.
- Automated AI tools such as ARTEX chain recon, secret scanning, credential attacks and API probing in minutes.
- Practice the loop: see the exposed code, attack it with curl, fix it, re-run the same curl.
- A forgotten endpoint is part of the attack surface; deleting it is the best fix.
- The four habits: never trust input, check ownership, hide secrets, expose only what's needed.

## 8. Next up

The API refuses a mass delete now, but it still tells strangers a lot about itself. [11.2 Keep secrets and internals out of sight](02-secrets-config-and-actuator-hardening.md) adds Spring Boot's built-in management endpoints, shows how much they leak when they're wide open, and moves the passwords out of the config file.
