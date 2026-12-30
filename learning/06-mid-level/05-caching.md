# 6.5 Caching

> Builds on: [6.4 Logging and Actuator](04-logging-and-actuator.md) and [6.1 AOP and proxies](01-aop-and-proxies.md). The Notes app loads the same note from the database every single time someone asks for it. This lesson keeps a copy in memory instead, and shows the bug you get when that copy goes out of date.

## 1. What it is

One annotation on `NoteService.getNote`:

```java
@Cacheable("notes")                         // remember the answer for each id
@Transactional(readOnly = true)
public NoteResponse getNote(Long id) {
    Note note = noteRepository.findById(id)
            .orElseThrow(() -> new NoteNotFoundException(id));
    return NoteResponse.from(note);
}
```

The first `GET /notes/1` runs the method as usual, and Spring stores the `NoteResponse` under the key `1`. The next `GET /notes/1` gets the stored copy straight back. The method, and its SQL, never run.

That store is a **cache**: a fast place that keeps the results of slow work. Finding the answer there is a **cache hit**; not finding it, so the real method runs, is a **cache miss**. Removing a copy that's no longer true is called **eviction**.

Spring's **cache abstraction** gives you the annotations. Where the copies actually live is up to a **cache provider**: a plain map in memory, a library like Caffeine, or a separate server like Redis.

## 2. Why it matters

- **The same question, over and over.** A shared shopping list might be opened a hundred times a day, and each `GET` is a trip to the database.
- **The database is shared and limited.** It has a small pool of connections (lesson 8.2) that creating and updating notes need too.
- **Memory is much faster.** A cached answer skips the query, the row mapping and the network hop.
- **But a cache is a copy.** If the note changes and the copy doesn't, users see old data. Half of caching is knowing when to throw copies away.

## 3. How it works

### 3.1 Break it: the same SELECT, every time

`application.yml` already prints every SQL statement, from lesson 3.5:

```yaml
spring:
  jpa:
    show-sql: true
```

Ask for note 1 twice:

```bash
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
```

```
Hibernate: select n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.id=?
Hibernate: select n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.id=?
```

Same note, same answer, two trips to the database. A thousand reads would be a thousand `SELECT`s.

### 3.2 Fix it: remember the answer with @Cacheable

Three small steps. Add `spring-boot-starter-cache` to `pom.xml` (section 4). Then switch caching on, once, in a new config class:

```java
@Configuration
@EnableCaching                  // look for cache annotations and wrap those beans
public class CacheConfig {
}
```

Finally, put `@Cacheable("notes")` on `getNote`, as in section 1. Restart, then run the same two requests:

```bash
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
```

```
Hibernate: select n1_0.id,n1_0.content,n1_0.created_at,n1_0.title from note n1_0 where n1_0.id=?
```

One `SELECT` for two requests. The second answer came from memory.

### 3.3 Break it: an update the cache never hears about

Let users rename a note. `NoteController` gets a `PUT`, and `UpdateNoteRequest` has the same two fields and rules as `CreateNoteRequest`:

```java
@PutMapping("/{id}")
public NoteResponse updateNote(@PathVariable Long id, @Valid @RequestBody UpdateNoteRequest request) {
    return noteService.updateNote(id, request);
}
```

`NoteService.updateNote` loads the note and changes it. Dirty checking writes the `UPDATE` at commit (lesson 5.2):

```java
@Transactional
public NoteResponse updateNote(Long id, UpdateNoteRequest request) {
    Note note = noteRepository.findById(id)
            .orElseThrow(() -> new NoteNotFoundException(id));
    note.update(request.title().trim(), request.content());   // a small method on Note
    return NoteResponse.from(note);
}
```

Read note 1, rename it, read it again:

```bash
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
curl -s -u "ana:$ANA_PASSWORD" -X PUT http://localhost:8080/notes/1 \
  -H "Content-Type: application/json" \
  -d '{"title": "Weekend groceries", "content": "Milk, eggs"}'
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
```

```
{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:40:51.182120Z"}
{"id":1,"title":"Weekend groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:40:51.182120Z"}
{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:40:51.182120Z"}
```

The database says "Weekend groceries". The cache still says "Groceries", and it will keep saying it until the app restarts. That old copy is a **stale** cache entry.

### 3.4 Fix it: evict on every write

Tell Spring to forget note `#id` whenever it changes. Put `@CacheEvict` on both methods that write:

```java
@CacheEvict(cacheNames = "notes", key = "#id")     // forget note #id after the update
@Transactional
public NoteResponse updateNote(Long id, UpdateNoteRequest request) { ... }

@CacheEvict(cacheNames = "notes", key = "#id")     // and after a delete
@Transactional
public void deleteNote(Long id) { ... }
```

`key = "#id"` means "the method parameter named `id`". Restart and repeat the three requests:

```bash
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
curl -s -u "ana:$ANA_PASSWORD" -X PUT http://localhost:8080/notes/1 \
  -H "Content-Type: application/json" \
  -d '{"title": "Weekend groceries", "content": "Milk, eggs"}'
curl -s -u "ana:$ANA_PASSWORD" http://localhost:8080/notes/1
```

```
{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:44:14.133361Z"}
{"id":1,"title":"Weekend groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:44:14.133361Z"}
{"id":1,"title":"Weekend groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:44:14.133361Z"}
```

The third read is a miss, so it runs one fresh `SELECT` and caches the new title. Delete note 1 as the admin and the next `GET` is a clean `404`, not a ghost from the cache.

### 3.5 What happens on a @Cacheable call, step by step

1. **The call hits the proxy**, not the real `NoteService` (lesson 6.1).
2. **The proxy builds a key** from the arguments. One argument, so the key is the id itself: `1`.
3. **It asks the `CacheManager`** (the object that holds every named cache) for the cache called `notes`.
4. **Hit:** it returns the stored `NoteResponse`. Your method body doesn't run: no SQL, no log line inside it.
5. **Miss:** it calls your real method, stores what comes back under `1`, then returns it.
6. **Exceptions aren't stored.** `GET /notes/99` throws `NoteNotFoundException` every time, and nothing is cached.

It's a proxy, so lesson 6.1's rule applies: `this.getNote(1L)` from inside `NoteService` skips the cache.

### 3.6 Where the copies live

With nothing else on the classpath, Spring Boot uses a simple map in memory. It has no size limit and never forgets on its own, so it's for learning only.

- **Caffeine** is a fast library for one copy of the app, with a size limit and a **TTL** (time to live: how long a copy may stay). With the Caffeine library added, one line sets both: `spring.cache.caffeine.spec: maximumSize=10000,expireAfterWrite=10m`.
- **Redis** is a separate server that several copies of the app share.

Why that matters: with Caffeine and three copies of the app, evicting note 1 on copy A doesn't touch copies B and C. A short TTL, or a shared Redis, keeps them honest.

### 3.7 What to cache, and what not to

**Good:** read often, changed rarely, fine if a few seconds old. One note's `NoteResponse`. Lookup data that almost never changes.

**Not good:**

- **`GET /notes`, the list.** It changes on every create, update and delete, so you'd evict it constantly.
- **Anything a security decision uses**, like a user's roles. An old copy could let someone in after access was removed.
- **Entities.** A `Note` is tied to a transaction and can be changed by whoever holds it. Cache the `NoteResponse` record, which is small and can't change.

## 4. Notes app example

**`pom.xml`**. In Spring Boot 4 the cache auto-configuration lives in its own module, so this starter is required:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-cache</artifactId>
</dependency>
```

**`CacheConfig`**, in the `config` package next to `SecurityConfig`:

```java
package com.example.demo.config;

import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableCaching
public class CacheConfig {
}
```

**`NoteService`**, with one read cached and both writes evicting:

```java
package com.example.demo.note;

import com.example.demo.note.dto.NoteResponse;
import com.example.demo.note.dto.UpdateNoteRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
public class NoteService {

    private final NoteRepository noteRepository;

    public NoteService(NoteRepository noteRepository) {
        this.noteRepository = noteRepository;
    }

    // createNote, getNotes and importNotes as in lessons 6.1, 6.2 and 6.4

    @Cacheable("notes")
    @Transactional(readOnly = true)
    public NoteResponse getNote(Long id) {
        Note note = noteRepository.findById(id)
                .orElseThrow(() -> new NoteNotFoundException(id));
        return NoteResponse.from(note);
    }

    @CacheEvict(cacheNames = "notes", key = "#id")
    @Transactional
    public NoteResponse updateNote(Long id, UpdateNoteRequest request) {
        Note note = noteRepository.findById(id)
                .orElseThrow(() -> new NoteNotFoundException(id));
        note.update(request.title().trim(), request.content());
        return NoteResponse.from(note);
    }

    @CacheEvict(cacheNames = "notes", key = "#id")
    @Transactional
    public void deleteNote(Long id) {
        noteRepository.deleteById(id);
    }
}
```

**`Note`** gets its small `update` method, and **`UpdateNoteRequest`** sits next to `CreateNoteRequest` in `note.dto`:

```java
public void update(String title, String content) {      // in Note
    this.title = title;
    this.content = content;
}

public record UpdateNoteRequest(@NotBlank @Size(max = 100) String title, String content) { }
```

**What happens over a few requests:**

| Request | Cache | SQL `SELECT`? |
|---|---|---|
| `GET /notes/1` | miss, stores note 1 | yes |
| `GET /notes/1` | hit | no |
| `PUT /notes/1` | evicts key 1 | yes (load, then `UPDATE`) |
| `GET /notes/1` | miss, stores the new title | yes |
| `DELETE /notes/1` (admin) | evicts key 1 | yes |
| `GET /notes/1` | miss, `404` | yes |

## 5. Common beginner mistakes

- **Forgetting `@EnableCaching`.** The annotations are silently ignored, and every call goes to the database.
- **Forgetting the starter.** With `@EnableCaching` but no `spring-boot-starter-cache`, Spring Boot 4 refuses to start: "No qualifying bean of type 'org.springframework.cache.CacheManager'".
- **Caching without evicting.** Section 3.3's stale title. Every write to cached data needs `@CacheEvict`.
- **Calling a `@Cacheable` method on `this`.** The call skips the proxy, so nothing is cached.
- **Caching entities.** Cache DTOs like `NoteResponse`.
- **The simple map in production.** No size limit means it can grow until memory runs out. Use Caffeine or Redis with limits and a TTL.

## 6. Interview corner

### Q1. How does `@Cacheable` work behind the scenes?
- **What it is:** Spring wraps the bean in a proxy. The proxy builds a key from the arguments and looks in the named cache. A hit returns the stored value without calling the method; a miss calls it and stores the result.
- **The goal:** avoid repeating slow work for the same input.
- **Notes example:** `getNote(1L)` runs one `SELECT`; later calls for note 1 come from the `notes` cache.

### Q2. How do you keep cached data from going stale?
- **What it is:** evict (`@CacheEvict`) or refresh (`@CachePut`) on every write, and set a TTL as a safety net.
- **The goal:** a cache that's a true copy, or wrong only briefly.
- **Notes example:** without `@CacheEvict` on `updateNote`, a renamed note kept its old title. With it, the next read loads the new one.

### Q3. Local cache or distributed cache?
- **What it is:** a local cache (Caffeine) lives inside one copy of the app. A distributed cache (Redis) is a separate server shared by all copies.
- **The goal:** local is fastest; distributed keeps every copy in step.
- **Notes example:** with three copies on Caffeine, a rename evicted on one copy still shows the old title on the others until the TTL runs out.

### Q4. What should you not cache?
- **What it is:** data that must be exact right now, data that changes on every write, and entities.
- **The goal:** never make a decision, especially a security one, from a stale copy.
- **Notes example:** cache one note's `NoteResponse`; don't cache `GET /notes`, users' roles, or `Note` entities.

## 7. Quick recap

- A cache keeps answers to slow questions; a hit skips the work, a miss does it and stores the result.
- `@EnableCaching` plus `@Cacheable` and `@CacheEvict` work through a proxy, so self-calls aren't cached.
- Evict on every write, or users see stale data.
- Use a real provider with a size limit and a TTL: Caffeine for one copy, Redis to share.
- Cache small DTOs that change rarely; never security decisions or entities.

## 8. Next up

Some work doesn't need to happen while the user waits at all, like sending a "new note" notification. [6.6 Async work and scheduling](06-async-and-scheduling.md) moves it off the request, and runs jobs on a timer.
