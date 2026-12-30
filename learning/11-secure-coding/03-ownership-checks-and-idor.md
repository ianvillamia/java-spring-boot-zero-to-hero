# 11.3 Check who owns the data (stopping IDOR)

> Builds on: [11.2 Keep secrets and internals out of sight](02-secrets-config-and-actuator-hardening.md), [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md) for `SecurityFilterChain`, 401 vs 403 and `@PreAuthorize`, and the login hint in [6.2 Spring Security basics](../06-mid-level/02-spring-security-basics.md). This lesson gives every note an owner, adds logins, and then reads someone else's note anyway.

### Prerequisite check: the Spring Security starter

```bash
grep -c "spring-boot-starter-security" pom.xml
```

If it prints `0`, add the starter inside `<dependencies>` and restart:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security</artifactId>
</dependency>
```

With the starter and no settings of its own, Boot locks every endpoint. Check it: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/notes` now prints `401`.

## 1. What it is

So far, a note belonged to nobody. Now each note gets an **owner**, and each request comes from a logged-in user. The mistake in this lesson is checking only the first part, "who are you?", and never the second, "is this note yours?":

```java
@Transactional(readOnly = true)
public NoteResponse getNote(Long id, String username) {
    Note note = noteRepository.findById(id)          // any note, whoever owns it
            .orElseThrow(() -> new NoteNotFoundException(id));
    return NoteResponse.from(note);
}
```

## 2. Why it matters

Note ids are small numbers that count up: 1, 2, 3. Anyone with an account can change `2` to `3` in a URL. If the API only checks that the user is logged in, every note in the database is one guess away.

This is the favourite probe of automated tools. **ARTEX** logs in with one account, then walks the ids, `/notes/1`, `/notes/2`, `/notes/3`, and compares the answers. A `200` with someone else's text is the finding. It takes seconds, and the logs show nothing but ordinary, successful requests.

## 3. How it works

### 3.1 Exposed: logins, owners, and no ownership check

**Users.** A small `AppUser` entity in a new `user` package:

```java
@Entity
public class AppUser {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(unique = true)
    private String username;
    private String password;      // plain text for now: lesson 11.6 fixes this
    private String role;          // "USER"

    protected AppUser() { }       // plus a constructor (username, password, role) and getters
}
```

Its repository, `AppUserRepository extends JpaRepository<AppUser, Long>`, adds one derived query: `Optional<AppUser> findByUsername(String username)`.

**Owners.** `Note` gets a new field and constructor parameter: the id of the user who wrote it.

```java
private Long ownerId;
public Note(String title, String content, Long ownerId) {
    this.title = title;
    this.content = content;
    this.ownerId = ownerId;
    this.createdAt = Instant.now();
}
public Long getOwnerId() { return ownerId; }
```

**Logins.** A `SecurityConfig` in a `security` package. HTTP Basic sends the username and password with every request, which keeps curl simple:

```java
@Configuration
public class SecurityConfig {
    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/actuator/health").permitAll()
                .anyRequest().authenticated())
            .httpBasic(Customizer.withDefaults());
        return http.build();
    }
}
```

In the same class, a bean tells Spring Security how to find a user. `{noop}` says "this password is stored as plain text":

```java
@Bean
UserDetailsService userDetailsService(AppUserRepository appUserRepository) {
    return username -> appUserRepository.findByUsername(username)
            .map(user -> User.withUsername(user.getUsername())
                    .password("{noop}" + user.getPassword())
                    .roles(user.getRole())
                    .build())
            .orElseThrow(() -> new UsernameNotFoundException(username));
}
```

**Two users and two notes.** A `CommandLineRunner`, like the one in lesson 2.6, fills the empty H2 database at startup:

```java
@Component
public class DemoDataLoader implements CommandLineRunner {
    // constructor taking AppUserRepository and NoteRepository left out
    @Override
    public void run(String... args) {
        AppUser alice = appUserRepository.save(new AppUser("alice", "alice-pass", "USER"));
        AppUser bob = appUserRepository.save(new AppUser("bob", "bob-pass", "USER"));
        noteRepository.save(new Note("Groceries", "Milk, eggs, bread", alice.getId()));
        noteRepository.save(new Note("Job interview", "Acme, Friday 10:00. Don't tell my manager.", bob.getId()));
    }
}
```

**The service.** The list is filtered by owner. The single read, shown in section 1, is not. `NoteController` passes `authentication.getName()` in, and `NoteService` turns the name into an id:

```java
@Transactional(readOnly = true)
public List<NoteResponse> getNotes(String username) {
    return noteRepository.findByOwnerId(userId(username)).stream().map(NoteResponse::from).toList();
}
private Long userId(String username) {
    return appUserRepository.findByUsername(username).orElseThrow().getId();
}
```

`createNote` passes `userId(username)` to the new `Note`, and `deleteNote(id)` is unchanged. Add `List<Note> findByOwnerId(Long ownerId);` to `NoteRepository`, then restart.

### 3.2 Attack it: alice reads bob's note

Log in as alice and ask for note 2, which belongs to bob:

```bash
curl -i -u alice:alice-pass http://localhost:8080/notes/2
```

```
HTTP/1.1 200
Content-Type: application/json

{"id":2,"title":"Job interview","content":"Acme, Friday 10:00. Don't tell my manager.","createdAt":"2026-12-22T09:40:12.378085Z"}
```

Bob's private note. Meanwhile alice's own list, `curl -s -u alice:alice-pass http://localhost:8080/notes`, shows only her "Groceries" note. It looks perfect, which is exactly why this bug survives code review. Reading is bad; deleting is worse:

```bash
curl -i -u alice:alice-pass -X DELETE http://localhost:8080/notes/2
```

```
HTTP/1.1 204
```

Now `curl -s -u bob:bob-pass http://localhost:8080/notes` prints `[]`. Bob's note is gone, and alice never had any right to it. Restart the app to get the notes back.

### 3.3 Fix it: ask "is it yours?" on every read and change

**1. Let the repository answer the ownership question.** Two more derived queries in `NoteRepository`:

```java
Optional<Note> findByIdAndOwnerId(Long id, Long ownerId);
boolean existsByIdAndOwnerId(Long id, Long ownerId);
```

**2. Read only your own note.** In `getNote`, replace `findById(id)`:

```java
Note note = noteRepository.findByIdAndOwnerId(id, userId(username))
        .orElseThrow(() -> new NoteNotFoundException(id));
```

**3. Guard the delete with `@PreAuthorize`.** First a small bean that answers the question, in the `note` package:

```java
@Component
public class NoteSecurity {
    // constructor taking NoteRepository and AppUserRepository left out
    public boolean isOwner(Long noteId, Authentication authentication) {
        Long userId = appUserRepository.findByUsername(authentication.getName()).orElseThrow().getId();
        return noteRepository.existsByIdAndOwnerId(noteId, userId);
    }
}
```

Then put `@EnableMethodSecurity` on `SecurityConfig` and this rule on the service method, and restart the app:

```java
@PreAuthorize("@noteSecurity.isOwner(#id, authentication)")
@Transactional
public void deleteNote(Long id) {
    noteRepository.deleteById(id);
}
```

### 3.4 Verify it: re-run the same curl

```bash
curl -i -u alice:alice-pass http://localhost:8080/notes/2
```

```
HTTP/1.1 404
Content-Type: application/problem+json

{"detail":"Note 2 not found","status":404,"title":"Note not found"}
```

The delete is refused too:

```bash
curl -i -u alice:alice-pass -X DELETE http://localhost:8080/notes/2
```

```
HTTP/1.1 403
Content-Type: application/json

{"timestamp":"2026-12-22T09:41:56.801Z","status":403,"error":"Forbidden","path":"/notes/2"}
```

Bob still sees his note with `curl -s -u bob:bob-pass http://localhost:8080/notes/2`, and alice still reads `/notes/1`.

### 3.5 Name it: IDOR

What you just exploited has a name: **IDOR**, short for **Insecure Direct Object Reference**. The API takes an id straight from the request and uses it without checking that the caller may use that object.

- The OWASP API Security Top 10 calls it **Broken Object Level Authorization** (API1:2023). It's number one.
- Authentication said "this is alice". Authorization must still say "and note 2 isn't hers".

**404 or 403?** The read answers `404`, the same as for a note that doesn't exist, so alice can't even learn that note 2 is there. The `@PreAuthorize` delete answers `403`: clear, but it admits the note exists. Both stop the attack; many teams prefer `404` for reads.

## 4. Notes app example

A fix without a test comes back the next time someone refactors. These tests log in as alice with `user(...)`, the helper from the Part 9 checkpoint, and run against the whole app (lesson [9.13](../09-testing/13-integration-tests-springboottest.md)). Both use `DemoDataLoader`'s data, so note 2 is always bob's:

```java
@SpringBootTest
@AutoConfigureMockMvc
class NoteOwnershipTest {
    @Autowired MockMvc mockMvc;

    @Test
    void aliceCannotReadBobsNote() throws Exception {
        mockMvc.perform(get("/notes/2").with(user("alice"))).andExpect(status().isNotFound());
    }

    @Test
    void aliceCannotDeleteBobsNote() throws Exception {
        mockMvc.perform(delete("/notes/2").with(user("alice"))).andExpect(status().isForbidden());
    }
}
```

## 5. Common beginner mistakes

- **Checking login but not ownership.** `anyRequest().authenticated()` only answers "who are you?". It never looks at the note.
- **Fixing the list but not the single read.** Every endpoint with an id in the path needs its own check: read, update and delete.
- **Trusting an owner id sent by the client.** The owner comes from the login, never from the request.
- **Thinking random ids fix it.** Hard-to-guess ids slow a tool down, but leaked ids still work. Check ownership anyway.
- **Calling a `@PreAuthorize` method from inside the same class.** The proxy is skipped, so the check never runs (lesson 6.1).

## 6. Interview corner

### Q1. What is IDOR?
- **What it is:** Insecure Direct Object Reference: the API uses an id from the request without checking that the caller may access that object.
- **The goal:** Every read and change of a stored object checks ownership or permission, not just login.
- **Notes app example:** Alice's `GET /notes/2` returned bob's note until `getNote` used `findByIdAndOwnerId`.

### Q2. Should a request for someone else's object get 403 or 404?
- **What it is:** `403` says "it exists, but not for you"; `404` says "nothing here for you".
- **The goal:** Pick one rule per API; `404` also hides whether the object exists.
- **Notes app example:** Reading bob's note gives `404`; the `@PreAuthorize` delete gives `403`.

### Q3. Where do you put the ownership check in a Spring Boot app?
- **What it is:** In the service layer, or in a `@PreAuthorize` rule on the service method, so every caller passes through it.
- **The goal:** One place that every entry point uses, not a check in each controller.
- **Notes app example:** `NoteService.getNote` scopes its query by owner; `deleteNote` carries `@PreAuthorize("@noteSecurity.isOwner(#id, authentication)")`.

## 7. Quick recap

- A login answers "who are you?"; an ownership check answers "is this yours?". You need both.
- IDOR is using an id from the request without that second check.
- Scope queries by owner (`findByIdAndOwnerId`), or guard methods with `@PreAuthorize`.
- Automated tools like ARTEX walk ids with one account and spot someone else's data.
- Verify with the same curl: bob's note now answers `404`, and deleting it answers `403`.

## 8. Next up

Ownership is checked against the id in the URL. But what if the request body carries ids of its own? [11.4 Never trust incoming JSON (validation and mass assignment)](04-safe-inputs-validation-and-mass-assignment.md) adds an update endpoint, sends it fields it never asked for, and watches it overwrite a note that isn't yours.
