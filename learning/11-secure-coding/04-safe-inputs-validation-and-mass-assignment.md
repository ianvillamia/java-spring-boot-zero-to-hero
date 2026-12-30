# 11.4 Never trust incoming JSON (validation and mass assignment)

> Builds on: [11.3 Check who owns the data (stopping IDOR)](03-ownership-checks-and-idor.md), [3.6 DTOs vs entities](../03-fundamentals/06-dtos-vs-entities.md), [3.7 Validation](../03-fundamentals/07-validation.md) and [4.3 Jackson](../04-common-libraries/03-jackson.md). Lesson 11.3 checked the id in the URL. This lesson adds an update endpoint and shows how fields in the request body can walk right past that check.

## 1. What it is

Jackson turns the JSON body into a Java object, and it fills **every field it can**. If the object is the `@Entity` itself, the client decides the values of fields it should never touch: the id, the owner, the dates.

A teammate wanted a quick update endpoint, so they gave `Note` setters and took the entity straight in:

```java
@PutMapping("/{id}")
public Note updateNote(@PathVariable Long id, @RequestBody Note note) {
    return noteService.updateNote(id, note);
}
```

## 2. Why it matters

A request body is a form the attacker fills in, and nothing stops them from adding boxes. Lesson 11.3's ownership check looked at the id in the URL. If the body carries its own id and owner, the check and the save can be talking about two different notes.

Automated tools like **ARTEX** probe this on every write endpoint: they read a `GET` response, copy its fields, then send them back with extra ones such as `id`, `ownerId` and `role`, and compare what changed. No guessing needed; the API's own answers list the field names.

## 3. How it works

### 3.1 Exposed: an update that binds the entity

Setters added to `Note`, so Jackson can fill it from JSON:

```java
public void setId(Long id) { this.id = id; }
public void setTitle(String title) { this.title = title; }
public void setContent(String content) { this.content = content; }
public void setOwnerId(Long ownerId) { this.ownerId = ownerId; }
```

The service method behind the controller above. It reuses lesson 11.3's ownership rule, then saves whatever arrived:

```java
@PreAuthorize("@noteSecurity.isOwner(#id, authentication)")
@Transactional
public Note updateNote(Long id, Note note) {
    return noteRepository.save(note);
}
```

Restart the app. Remember: note 1 is alice's, note 2 is bob's.

### 3.2 Attack it: bob edits his note and takes alice's

Bob updates **his own** note 2, but the body names note 1 and makes him its owner:

```bash
curl -i -u bob:bob-pass -X PUT http://localhost:8080/notes/2 \
  -H "Content-Type: application/json" \
  -d '{"id": 1, "title": "Groceries", "content": "Bob was here", "ownerId": 2}'
```

```
HTTP/1.1 200
Content-Type: application/json

{"title":"Groceries","content":"Bob was here","ownerId":2,"createdAt":"2026-12-22T09:48:59.100247Z","id":1}
```

The check passed, because bob owns note 2, the id in the URL. Then `save` used the id in the body. **Note 1 was overwritten**, it now belongs to bob, and its date was reset. Alice asks for her own note:

```bash
curl -i -u alice:alice-pass http://localhost:8080/notes/1
```

```
HTTP/1.1 404
Content-Type: application/problem+json

{"detail":"Note 1 not found","status":404,"title":"Note not found"}
```

### 3.3 Fix it: a strict request DTO, and nothing else gets in

**1. A request DTO with only the fields a client may change,** and the rules for them (lesson 3.7):

```java
public record UpdateNoteRequest(@NotBlank @Size(max = 100) String title,
                                @Size(max = 10_000) String content) {
}
```

**2. Remove the four setters from `Note`.** Give it one method that changes only what an update may change:

```java
public void update(String title, String content) {
    this.title = title;
    this.content = content;
}
```

**3. Load the note by id and owner, then change it.** The id comes from the URL and the owner from the login. Nothing comes from the body except the title and content:

```java
@Transactional
public NoteResponse updateNote(Long id, UpdateNoteRequest request, String username) {
    Note note = noteRepository.findByIdAndOwnerId(id, userId(username))
            .orElseThrow(() -> new NoteNotFoundException(id));
    note.update(request.title().trim(), request.content());
    return NoteResponse.from(note);
}
```

The controller takes `@Valid @RequestBody UpdateNoteRequest request, Authentication authentication`, passes `authentication.getName()`, and returns the `NoteResponse`. The `@PreAuthorize` goes away: the owner-scoped query already checks.

**4. Refuse unknown fields instead of skipping them.** Lesson 4.3 said Boot's Jackson ignores unknown properties. Turn that into a loud `400` in `application.yml`:

```yaml
spring:
  jackson:
    deserialization:
      fail-on-unknown-properties: true
```

**5. Answer that `400` yourself.** Otherwise Boot forwards the error to its `/error` page, which Spring Security protects, and a caller without a login gets a confusing `401`. Add this to `GlobalExceptionHandler`, as in lesson 3.8:

```java
@ExceptionHandler(HttpMessageNotReadableException.class)
public ProblemDetail handleUnreadableJson(HttpMessageNotReadableException ex) {
    ProblemDetail problem = ProblemDetail.forStatusAndDetail(
            HttpStatus.BAD_REQUEST, "The request body has unknown fields or is not valid JSON");
    problem.setTitle("Malformed request");
    return problem;
}
```

Restart the app.

### 3.4 Verify it: re-run the same curl

```bash
curl -i -u bob:bob-pass -X PUT http://localhost:8080/notes/2 \
  -H "Content-Type: application/json" \
  -d '{"id": 1, "title": "Groceries", "content": "Bob was here", "ownerId": 2}'
```

```
HTTP/1.1 400
Content-Type: application/problem+json

{"detail":"The request body has unknown fields or is not valid JSON","status":400,"title":"Malformed request"}
```

Alice's note is untouched: `curl -s -u alice:alice-pass http://localhost:8080/notes/1` still shows `"Milk, eggs, bread"`. An honest update still works, and a blank title is stopped by `@Valid`:

```
PUT /notes/2  {"title": "Job interview", "content": "Moved to Monday"}  ->  200
PUT /notes/2  {"title": "", "content": "x"}                             ->  400 Validation failed, field "title"
PUT /notes/1  as bob, {"title": "Mine now", "content": "x"}             ->  404
```

### 3.5 Name it: mass assignment

The attack you just ran is called **mass assignment**, also known as **over-posting**: the framework copies every field in the request onto an object, including fields the client should never set.

- The OWASP API Security Top 10 groups it under **Broken Object Property Level Authorization** (API3:2023): the user may touch the object, but not every property of it.
- Lesson 3.6 met it on create. On update it's worse, because the object already exists and belongs to someone.

Two layers stop it: a DTO that simply has no `id` or `ownerId` to fill, and `fail-on-unknown-properties` so a probe gets a clear `400` instead of a silent skip.

## 4. Notes app example

The same hole appears wherever an entity meets a request body. A sign-up endpoint that saves an `AppUser` straight from JSON (with setters added to `AppUser`) lets anyone pick their own role. Sign-up must be public, so `SecurityConfig` permits it:

```java
.requestMatchers(HttpMethod.POST, "/users").permitAll()
```

```java
@PostMapping("/users")
@ResponseStatus(HttpStatus.CREATED)
public AppUser signUp(@RequestBody AppUser user) {
    return appUserRepository.save(user);
}
```

```bash
curl -i -X POST http://localhost:8080/users -H "Content-Type: application/json" \
  -d '{"username": "mallory", "password": "pass1234", "role": "ADMIN"}'
```

```
HTTP/1.1 201
Content-Type: application/json

{"username":"mallory","password":"pass1234","role":"ADMIN","id":3}
```

An admin account, and the password echoed back. The fix follows the same recipe: a `SignUpRequest` with only what the client may choose, and the role set by the server.

```java
public record SignUpRequest(@NotBlank @Size(max = 50) String username,
                            @NotBlank @Size(min = 8, max = 100) String password) { }

@PostMapping("/users")
@ResponseStatus(HttpStatus.CREATED)
public void signUp(@Valid @RequestBody SignUpRequest request) {
    appUserRepository.save(new AppUser(request.username(), request.password(), "USER"));
}
```

Remove the setters from `AppUser` again. The same curl now gets `400` with `"title":"Malformed request"`, and the method returns nothing, so no password goes back out.

## 5. Common beginner mistakes

- **`@RequestBody` on an `@Entity`.** It invites every field in. Always take a request DTO.
- **Adding setters "so Jackson works".** Setters on an entity are an open door; use a DTO and one method that changes the allowed fields.
- **Trusting the id in the body.** The id comes from the URL, the owner from the login.
- **Validation only on create.** Updates need `@Valid` and the same limits.
- **Returning the entity.** Responses leak fields like `password` and `ownerId`; return a response DTO.

## 6. Interview corner

### Q1. What is mass assignment?
- **What it is:** The framework copies every field in the request onto an object, including fields the client should never set, such as `id`, `role` or `ownerId`.
- **The goal:** Only the fields a client may change can ever reach the object.
- **Notes app example:** Bob's `PUT /notes/2` with `"id": 1, "ownerId": 2` overwrote alice's note until `UpdateNoteRequest` replaced the entity.

### Q2. Why does fail-on-unknown-properties help, if the DTO already ignores extra fields?
- **What it is:** It turns a silent skip into a `400` for any field the DTO doesn't have.
- **The goal:** Probes get a clear refusal, and typos in honest clients show up at once.
- **Notes app example:** The tampered body now gets `400 Malformed request` instead of a quiet `200`.

### Q3. Where should the id and owner of an update come from?
- **What it is:** The id from the URL, the owner from the logged-in user; never from the JSON body.
- **The goal:** The ownership check and the change always talk about the same object.
- **Notes app example:** `findByIdAndOwnerId(id, userId(username))` loads the note, then `note.update(title, content)` changes it.

## 7. Quick recap

- Jackson fills every field it can; an entity in a request body lets the client set `id`, owner and more.
- Mass assignment can slip past an ownership check that looks only at the URL.
- Use a strict request DTO with `@Valid`, load by id and owner, and change only allowed fields.
- `fail-on-unknown-properties: true` plus a `HttpMessageNotReadableException` handler gives a clean `400`.
- Automated tools like ARTEX copy field names from responses and send them back with extras.

## 8. Next up

The body can't smuggle fields in any more. But a single text field can still carry a surprise. [11.5 Stopping injection with safe JPA queries](05-safe-queries-and-injection.md) adds a search box and turns one search term into a command for the database.
