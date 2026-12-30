# 6.2 Spring Security basics

> Builds on: [6.1 AOP and proxies](01-aop-and-proxies.md). The Notes app works, but anyone who can reach it can read, change and delete every note. This lesson locks it down, one curl at a time.

## 1. What it is

Ask the Notes app for every note, without saying who you are:

```bash
curl -i http://localhost:8080/notes          # no name, no password
```

```
HTTP/1.1 200
Content-Type: application/json

[{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:15:04.318638Z"}]
```

It just answers. A stranger could create notes or delete yours the same way.

**Spring Security** is the Spring project that puts two questions in front of every request, before your controller runs:

1. **Who are you?** Proving that is called **authentication**. Here, you'll send a username and password.
2. **What may you do?** Checking that is called **authorization**. Here, any signed-in user may read and write notes, but only an admin may delete one.

## 2. Why it matters

- **Notes are private.** A shopping list is harmless, but notes also hold addresses, plans and passwords people shouldn't have written down.
- **Checks by hand get forgotten.** You could check a header at the top of every controller method. One missed method is a hole, and nobody notices until someone uses it.
- **One place for every rule.** Spring Security checks each request in one central spot, so a new endpoint is protected the day you add it, and the client gets the right "no": sign in (`401`) or give up (`403`).

## 3. How it works

### 3.1 Break it: anyone can read, write and delete

First give the app a list and a delete endpoint. Lesson 3.3 sketched both; here they are for real, in `NoteController`:

```java
@GetMapping                                        // GET /notes: every note
public List<NoteResponse> getNotes() {
    return noteService.getNotes();
}

@DeleteMapping("/{id}")                            // DELETE /notes/7
@ResponseStatus(HttpStatus.NO_CONTENT)             // 204: done, nothing to send back
public void deleteNote(@PathVariable Long id) {
    noteService.deleteNote(id);
}
```

And the two methods behind them, in `NoteService`:

```java
@Transactional(readOnly = true)
public List<NoteResponse> getNotes() {
    return noteRepository.findAll().stream().map(NoteResponse::from).toList();
}

@Transactional
public void deleteNote(Long id) {
    noteRepository.deleteById(id);
}
```

Now act like a stranger:

```bash
curl -i -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -i http://localhost:8080/notes
curl -i -X DELETE http://localhost:8080/notes/1
```

```
HTTP/1.1 201
HTTP/1.1 200
HTTP/1.1 204
```

Created, read, deleted. Nobody asked who you were.

### 3.2 Fix it: add Spring Security and your own rules

**Step 1: add the starter** (section 4 shows the `pom.xml` lines) and restart. With no settings at all, Spring Boot's auto-configuration (lesson 2.5) locks everything and prints a throwaway `Using generated security password: ...` line in the console:

```bash
curl -i http://localhost:8080/notes
```

```
HTTP/1.1 401
WWW-Authenticate: Basic realm="Realm", charset="UTF-8"
```

**`401 Unauthorized`** means "I don't know who you are". The `WWW-Authenticate: Basic` header tells the client how to sign in: send a username and password.

**Step 2: write your own rules.** Declare a `SecurityFilterChain` bean in a new `SecurityConfig` class:

```java
@Bean
SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
    http
        .csrf(csrf -> csrf.disable())                          // why it's safe here: section 3.5
        .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(auth -> auth
            .requestMatchers(HttpMethod.DELETE, "/notes/**").hasRole("ADMIN")   // only admins delete
            .requestMatchers("/notes/**").hasRole("USER")                        // the rest: any user
            .anyRequest().authenticated())                                       // safety net
        .httpBasic(Customizer.withDefaults());                 // username + password on every request
    return http.build();
}
```

Rules are read top to bottom, and the **first match wins**, so the specific `DELETE` rule sits above the general one.

**Step 3: add two users.** They live in a second class, `UserConfig`, and their passwords come from environment variables, never from a file in Git (lesson 2.6):

```java
@Bean
UserDetailsService users(PasswordEncoder encoder,
                         @Value("${ANA_PASSWORD}") String anaPassword,
                         @Value("${ADMIN_PASSWORD}") String adminPassword) {
    return new InMemoryUserDetailsManager(
            User.withUsername("ana").password(encoder.encode(anaPassword)).roles("USER").build(),
            User.withUsername("admin").password(encoder.encode(adminPassword)).roles("USER", "ADMIN").build());
}
```

Set the two variables in your terminal (pick your own values), then start the app:

```bash
export ANA_PASSWORD='choose-a-password'
export ADMIN_PASSWORD='choose-another-password'
./mvnw spring-boot:run
```

Now repeat the stranger's requests, and try deleting as Ana:

```bash
curl -i http://localhost:8080/notes
curl -i -u "ana:wrong-password" http://localhost:8080/notes
curl -i -u "ana:$ANA_PASSWORD" -X DELETE http://localhost:8080/notes/1
```

```
HTTP/1.1 401
HTTP/1.1 401
HTTP/1.1 403
Content-Type: application/json

{"timestamp":"2026-12-22T09:20:55.217Z","status":403,"error":"Forbidden","path":"/notes/1"}
```

No login or a wrong password gets `401`. Ana signed in fine, but she isn't an admin, so she gets **`403 Forbidden`**: "I know who you are, and you may not do this."

### 3.3 Sign in and try again

`curl -u name:password` sends the pair in an `Authorization: Basic ...` header. Use the environment variable, so the password never shows up in your shell history:

```bash
curl -i -u "ana:$ANA_PASSWORD" -X POST http://localhost:8080/notes \
  -H "Content-Type: application/json" \
  -d '{"title": "Groceries", "content": "Milk, eggs"}'
curl -i -u "ana:$ANA_PASSWORD" http://localhost:8080/notes
curl -i -u "admin:$ADMIN_PASSWORD" -X DELETE http://localhost:8080/notes/1
```

```
HTTP/1.1 201
HTTP/1.1 200
HTTP/1.1 204
```

Ana creates and reads; the admin deletes. Same requests as section 3.1, but now each one had to say who sent it.

### 3.4 What happens to each request, step by step

Spring Security is a row of small checks called **filters**. A filter sees every HTTP request before any controller and can let it through or stop it. The row is the **filter chain**, and `SecurityFilterChain` is your recipe for it.

1. **Tomcat receives the request** and hands it to Spring Security's filters, before the `DispatcherServlet` (lesson 3.3).
2. **The Basic filter reads the `Authorization` header**, asks `UserDetailsService` for that user, and checks the password with `BCryptPasswordEncoder`.
3. **If they match, it records who you are** (Ana, role `USER`) for the rest of this request.
4. **The authorization filter checks your rules** in order. `DELETE /notes/1` matches the `ADMIN` rule.
5. **No user means `401`. A user without the role means `403`.** Either way, `NoteController` never runs. If everything passes, the request reaches `NoteController` as before.

```
curl ─► Tomcat ─► Basic filter (who are you?) ─► authorization filter (may you?) ─► NoteController
                       │ no or wrong password            │ wrong role
                       ▼                                 ▼
                      401                               403
```

### 3.5 Passwords, sessions and CSRF

`BCryptPasswordEncoder` turns `encoder.encode(anaPassword)` into a **hash**: scrambled text that can't be turned back into the password. On sign-in, Spring hashes what you sent and compares the two hashes.

BCrypt is slow on purpose, so a stolen list of hashes takes ages to guess. It also mixes a random **salt** into each one, so two users with the same password get different hashes. Never write your own hashing.

`STATELESS` means the server keeps no memory of you between requests. Every request carries its own username and password, and no session cookie is ever created.

**CSRF** (cross-site request forgery) is an attack where another website tricks a browser into sending a request with your cookies. Spring's protection blocks that.

Our clients are curl and apps, and we never set a login cookie, so turning it off is a conscious choice here. If a browser page ever signs in to this API with a cookie, turn it back on.

### 3.6 A rule on the method itself

URL rules are the main lock. You can also put a rule right on a service method:

```java
@PreAuthorize("hasRole('ADMIN')")              // checked before the method body runs
@Transactional
public void deleteNote(Long id) {
    noteRepository.deleteById(id);
}
```

This needs `@EnableMethodSecurity` on `SecurityConfig`, and it works through the proxy from lesson 6.1. So the same trap applies: a call on `this` skips the check.

### 3.7 From passwords to tokens: JWT basics

Sending a password with every request is fine for learning and for small internal tools. Bigger apps sign in once with a separate login service and get a **token** back. The client then sends `Authorization: Bearer <token>` instead of a password.

The usual token format is a **JWT** (JSON Web Token): three Base64 parts joined by dots, `header.payload.signature`. The payload holds facts like `"sub": "ana"` and `"roles": ["USER"]`. Anyone can read it, but only the login service can sign it, so a changed token fails the check.

Two rules follow: never put secrets in a JWT, and keep its lifetime short. In Spring, `http.oauth2ResourceServer(oauth2 -> oauth2.jwt(Customizer.withDefaults()))` replaces `httpBasic` once you have such a login service.

## 4. Notes app example

**`pom.xml`:**

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security</artifactId>
</dependency>
```

**`SecurityConfig`**, in a new `config` package:

```java
package com.example.demo.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers(HttpMethod.DELETE, "/notes/**").hasRole("ADMIN")
                .requestMatchers("/notes/**").hasRole("USER")
                .anyRequest().authenticated())
            .httpBasic(Customizer.withDefaults());
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
```

**`UserConfig`**, kept apart so a test can load the rules without real passwords (lesson 6.3 does):

```java
package com.example.demo.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;

@Configuration
public class UserConfig {

    @Bean
    UserDetailsService users(PasswordEncoder encoder,
                             @Value("${ANA_PASSWORD}") String anaPassword,
                             @Value("${ADMIN_PASSWORD}") String adminPassword) {
        return new InMemoryUserDetailsManager(
                User.withUsername("ana").password(encoder.encode(anaPassword)).roles("USER").build(),
                User.withUsername("admin").password(encoder.encode(adminPassword)).roles("USER", "ADMIN").build());
    }
}
```

If `ANA_PASSWORD` isn't set, the app refuses to start with a clear error, which beats running with no password. `NoteService` gets `getNotes` and `deleteNote` exactly as in section 3.1.

| Request | No login | `ana` (USER) | `admin` (USER, ADMIN) |
|---|---|---|---|
| `GET /notes` | 401 | 200 | 200 |
| `POST /notes` | 401 | 201 | 201 |
| `DELETE /notes/1` | 401 | 403 | 204 |

## 5. Common beginner mistakes

- **Mixing up 401 and 403.** `401`: we don't know who you are. `403`: we know, and the answer is no.
- **General rules above specific ones.** With `"/notes/**"` first, its `USER` rule matches every `DELETE` before the `ADMIN` rule is read, so Ana could delete.
- **Passwords in code or `application.yml`.** Both end up in Git. Use environment variables.
- **A catch-all `@ExceptionHandler(Exception.class)`** (lesson 3.8) swallowing a refused `@PreAuthorize` call. The client gets `500` instead of `403`. Add a handler for `AccessDeniedException` that answers `403`, or keep the rule in the URL rules.
- **Turning CSRF off "because the error went away"** on an app that signs in with browser cookies. That reopens the attack.

## 6. Interview corner

### Q1. What is the difference between authentication and authorization?
- **What it is:** authentication proves who you are; authorization decides what you may do.
- **The goal:** let only known users in, then limit each one to what they're allowed.
- **Notes example:** Ana's password authenticates her. Her `USER` role lets her create notes, but not delete them.

### Q2. How does Spring Security handle a request?
- **What it is:** a chain of filters runs before the `DispatcherServlet`. One reads credentials, another checks your rules, and a failure stops the request with `401` or `403`.
- **The goal:** one central place that checks every request, so no endpoint is forgotten.
- **Notes example:** `DELETE /notes/1` from Ana stops at the authorization filter with `403`; `NoteController` never runs.

### Q3. When is it safe to disable CSRF protection?
- **What it is:** CSRF protection stops other sites from riding on a browser's automatic cookies. It's only needed when the browser sends credentials on its own.
- **The goal:** block forged requests without breaking API clients.
- **Notes example:** our stateless API is called with an explicit `Authorization` header from curl and apps, so it's off. A browser app with a login cookie keeps it on.

### Q4. What is a JWT, and what are its risks?
- **What it is:** a signed token with a header, a readable payload and a signature, sent as `Authorization: Bearer <token>`.
- **The goal:** let an API trust who you are without a password on every request.
- **Notes example:** a token with `"sub": "ana"` and `"roles": ["USER"]`. Anyone can read it, so it holds no secrets, and it expires quickly in case it's stolen.

## 7. Quick recap

- Authentication = who you are; authorization = what you may do. No user: `401`. Wrong role: `403`.
- Spring Security is a chain of filters, configured by your `SecurityFilterChain` bean. The first matching rule wins.
- Passwords are stored as BCrypt hashes and arrive through environment variables.
- Our API is stateless with HTTP Basic, so CSRF can be off. Tokens like JWTs replace passwords in bigger apps.
- `@PreAuthorize` puts a rule on a method, through the same proxy as lesson 6.1.

## 8. Next up

The rules work today. Tests prove they still work after the next change: [6.3 Testing](03-testing.md).
