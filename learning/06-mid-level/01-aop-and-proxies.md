# 6.1 AOP and proxies

> Builds on: [3.10 Layered architecture and how Part 3 connects](../03-fundamentals/10-layered-architecture-and-how-it-all-connects.md) and [5.3 Transactions](../05-data/03-transactions.md). Part 3 left you with a working Notes app, and `@Transactional` on its service methods. This lesson starts on the day `@Transactional` quietly does nothing, and shows you why.

## 1. What it is

Here are two methods in `NoteService`. One imports a list of notes, and the other saves them "all or nothing":

```java
public List<NoteResponse> importNotes(List<CreateNoteRequest> requests) {
    return this.saveAll(requests);              // calls a method on the same object
}

@Transactional                                  // all or nothing... right?
public List<NoteResponse> saveAll(List<CreateNoteRequest> requests) {
    List<NoteResponse> saved = new ArrayList<>();
    for (CreateNoteRequest request : requests) {
        saved.add(createNote(request));         // throws on a duplicate title
    }
    return saved;
}
```

If the second note has a duplicate title, you'd expect the whole import to roll back. It doesn't: the first note stays saved. Section 3 proves it with curl.

The reason is simple once you see it. `NoteController` never talks to your `NoteService` object directly. Spring hands it a **stand-in** that looks exactly like `NoteService` and sits in front of it. The stand-in starts and ends transactions, then passes each call on to your real object.

That stand-in is called a **proxy**. Writing extra behaviour once (a transaction, a timer, a security check) and letting Spring wrap it around many methods has a name too: **AOP**, aspect-oriented programming. AOP is the idea; the proxy is how Spring does it.

## 2. Why it matters

- **It explains real bugs.** "`@Transactional` didn't roll back" is almost always a call that skipped the stand-in, like `this.saveAll(...)` above.
- **The same wrapper comes back all through Part 6.** Security rules, caching and background jobs (lessons 6.2, 6.5 and 6.6) all ride on it, and all break the same way.
- **It saves you from copy-paste.** Without it, timing a method looks like this:

```java
public NoteResponse createNote(CreateNoteRequest request) {
    long start = System.currentTimeMillis();
    try {
        // ... the real work: check the title, save, map ...
    } finally {
        log.info("createNote took {} ms", System.currentTimeMillis() - start);
    }
}
```

Now picture those lines in `getNote`, `importNotes` and every method you add later. Section 3.4 writes them once instead.

## 3. How it works

### 3.1 Break it: an import that half-saves

Add an import endpoint to `NoteController`:

```java
@PostMapping("/import")
@ResponseStatus(HttpStatus.CREATED)
public List<NoteResponse> importNotes(@RequestBody List<@Valid CreateNoteRequest> requests) {
    return noteService.importNotes(requests);     // @Valid checks each note (lesson 3.7)
}
```

Add `importNotes` and `saveAll` to `NoteService` exactly as in section 1, with `@Transactional` only on `saveAll`. Restart, then import two notes whose titles clash:

```bash
curl -i -X POST http://localhost:8080/notes/import \
  -H "Content-Type: application/json" \
  -d '[{"title": "Groceries", "content": "Milk, eggs"}, {"title": "groceries", "content": "Bread"}]'
```

```
HTTP/1.1 409
Content-Type: application/problem+json

{"detail":"A note titled 'groceries' already exists","status":409,"title":"Duplicate title"}
```

The import failed, so nothing should be saved. Check note 1:

```bash
curl -i http://localhost:8080/notes/1
```

```
HTTP/1.1 200
Content-Type: application/json

{"id":1,"title":"Groceries","content":"Milk, eggs","createdAt":"2026-12-22T09:15:04.318638Z"}
```

Half the import is in the database. Here's what happened, call by call:

```
NoteController ── importNotes() ──► NoteService stand-in     no @Transactional here, so it
                                         │                   just passes the call through
                                         ▼
                                    real NoteService.importNotes()
                                         │ this.saveAll(...)  ◄── a plain Java call on the real
                                         ▼                        object; the stand-in never sees it
                                    real NoteService.saveAll()   (its @Transactional is never read)
```

`this` is always the real object, never the stand-in. So `saveAll` runs with no transaction, and each `save` commits on its own.

### 3.2 Fix it: put @Transactional where the call comes in

Move the annotation to the method `NoteController` calls. The stand-in reads it there, before the call reaches your code:

```java
@Transactional                                   // the call from NoteController lands here
public List<NoteResponse> importNotes(List<CreateNoteRequest> requests) {
    return this.saveAll(requests);               // now runs inside importNotes' transaction
}

public List<NoteResponse> saveAll(List<CreateNoteRequest> requests) { ... }   // unchanged, no annotation
```

Restart and run the same two commands. The import still gets `409`, and now note 1 is gone:

```bash
curl -i http://localhost:8080/notes/1
```

```
HTTP/1.1 404
Content-Type: application/problem+json

{"detail":"Note 1 was not found","status":404,"title":"Not found"}
```

The duplicate rolled back the whole import, which is what "all or nothing" promised. Two other fixes work too: move `saveAll` into a different bean (a call between beans goes through the stand-in), or call it from outside the class.

### 3.3 How Spring builds the stand-in, step by step

You can see the stand-in yourself. Log `noteService.getClass().getName()` in `NoteController`'s constructor and you get `com.example.demo.note.NoteService$$SpringCGLIB$$0`, not plain `NoteService`. Here is how it got there:

1. **Spring creates the real `NoteService`** and passes it `NoteRepository`, as in lesson 3.4.
2. **A checker looks at every new bean.** It's a `BeanPostProcessor`, a hook that sees each bean right after creation (lesson 2.4). It asks: "does any method here need extra behaviour?" It finds `@Transactional`.
3. **It builds the proxy.** Spring Boot uses a library called **CGLIB** to generate a subclass of `NoteService` at runtime. Each public method is overridden to run the extra behaviour, then call your real method.
4. **Spring stores the proxy as the bean.** `NoteController` receives the proxy and never knows the difference.

You met one of these before: the `NoteRepository` object in lesson 3.5 is a proxy too.

### 3.4 Your own wrapper: time every NoteService method

Now replace the copy-pasted timer from section 2. Add Spring Boot's AspectJ starter (section 4 shows the `pom.xml` lines), then one class:

```java
@Slf4j                                    // Lombok's logger (lesson 6.4)
@Aspect                                   // this class holds code that wraps other methods
@Component                                // and Spring should create it as a bean
public class TimingAspect {

    @Around("within(com.example.demo.note.NoteService)")   // every NoteService method
    public Object time(ProceedingJoinPoint call) throws Throwable {
        long start = System.currentTimeMillis();
        try {
            return call.proceed();        // run the real NoteService method
        } finally {
            log.info("{} took {} ms", call.getSignature().toShortString(), System.currentTimeMillis() - start);
        }
    }
}
```

Restart and run the import from section 3.1 again. The console shows:

```
INFO ... [nio-8080-exec-1] com.example.demo.common.TimingAspect : NoteService.importNotes(..) took 41 ms
```

One line, for `importNotes` only. `saveAll` and `createNote` ran too, but through `this`, so the timer never saw them. That's section 3.1's trap again, from a new angle.

Now the AOP words, each in one sentence:

- **Aspect**: a class that holds extra behaviour, like `TimingAspect`.
- **Advice**: the method that runs around the real one, like `time`. `@Around` means "before and after".
- **Pointcut**: the rule that picks which methods get the advice, like `within(com.example.demo.note.NoteService)`.
- **Join point**: one real method call being wrapped. `ProceedingJoinPoint` is that call, and `proceed()` lets it continue.

Jobs like timing, transactions and security checks are called **cross-cutting concerns**: they cut across many classes but aren't the main job of any of them.

### 3.5 When the stand-in can't help

Every item here has the same root: the call didn't go through the proxy, or the proxy was told not to roll back.

- **A call on `this`.** Section 3.1. Annotate the method called from outside.
- **A `private` method.** A subclass can't override it, so the annotation is ignored. Annotate `public` methods.
- **A `final` method or class.** Same reason. A `final` method runs unwrapped; a `final` class can't be proxied at all.
- **An object made with `new`.** `new NoteService(...)` is a plain object Spring never saw. Always let Spring inject it.
- **A call from `@PostConstruct`.** It runs on the real object before the proxy exists (step 3 above).
- **Catching the exception yourself.** The proxy only sees what leaves the method. Swallow it, and the proxy commits.

One more trap: by default, a rollback only happens for unchecked exceptions (lesson 5.3). A checked exception such as `IOException` commits:

```java
@Transactional(rollbackFor = Exception.class)   // without this, an IOException would commit the note
public NoteResponse createNoteWithBackup(CreateNoteRequest request) throws IOException {
    NoteResponse note = createNote(request);                                        // the INSERT runs...
    Files.writeString(backupFolder.resolve(note.id() + ".txt"), note.content());   // ...then this fails
    return note;
}
```

(`backupFolder` is a `Path` field on `NoteService`.)

## 4. Notes app example

The finished pieces. First, the AspectJ starter in `pom.xml`:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-aspectj</artifactId>
</dependency>
```

**`NoteService`**, with the import fixed (the methods from Part 3 stay the same):

```java
package com.example.demo.note;

import com.example.demo.note.dto.CreateNoteRequest;
import com.example.demo.note.dto.NoteResponse;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NoteService {

    private final NoteRepository noteRepository;

    public NoteService(NoteRepository noteRepository) {
        this.noteRepository = noteRepository;
    }

    // createNote and getNote as in Part 3

    @Transactional
    public List<NoteResponse> importNotes(List<CreateNoteRequest> requests) {
        return this.saveAll(requests);
    }

    public List<NoteResponse> saveAll(List<CreateNoteRequest> requests) {
        List<NoteResponse> saved = new ArrayList<>();
        for (CreateNoteRequest request : requests) {
            saved.add(createNote(request));
        }
        return saved;
    }
}
```

**`TimingAspect`**, in the `common` package next to `GlobalExceptionHandler` (lesson 3.9):

```java
package com.example.demo.common;

import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.stereotype.Component;

@Slf4j
@Aspect
@Component
public class TimingAspect {

    @Around("within(com.example.demo.note.NoteService)")
    public Object time(ProceedingJoinPoint call) throws Throwable {
        long start = System.currentTimeMillis();
        try {
            return call.proceed();
        } finally {
            log.info("{} took {} ms", call.getSignature().toShortString(), System.currentTimeMillis() - start);
        }
    }
}
```

`TimingAspect` never catches the exception. `finally` logs the time and the exception keeps going, so the transaction still rolls back and `GlobalExceptionHandler` still answers `409`.

## 5. Common beginner mistakes

- **Thinking the annotation does the work.** `@Transactional` is only a label. The proxy reads it. No proxy in the path, no transaction.
- **Calling an annotated method on `this`** and expecting the extra behaviour. It skips the proxy every time.
- **Swallowing exceptions** in an aspect or a transactional method. The proxy thinks everything worked and commits.
- **Pointcuts that match too much.** `within(com.example.demo..*)` wraps every method in the app, getters included. Keep the rule narrow, like one class.
- **Business rules inside an aspect.** "Titles are unique" belongs in `NoteService`, where people look for it. Aspects are for timing, logging and other shared jobs.
- **Being surprised by `NoteService$$SpringCGLIB$$0`** in a log or debugger. That's the proxy, and it's normal.

## 6. Interview corner

### Q1. What is AOP, and how does Spring implement it?
- **What it is:** a way to add shared behaviour (transactions, timing, security checks) around many methods without writing it inside each one. Spring does it with proxies that wrap your beans.
- **The goal:** keep business code about business rules, and keep shared jobs in one place.
- **Notes example:** `TimingAspect` times every `NoteService` method, while `NoteService` itself contains no timing code.

### Q2. Why doesn't `@Transactional` work when a method calls another method in the same class?
- **What it is:** the self-invocation problem. Extra behaviour only runs when a call goes through the proxy, and `this` is the real object.
- **The goal:** know where your transaction really starts, so changes are saved or undone together.
- **Notes example:** `importNotes` called `this.saveAll`, and only `saveAll` had `@Transactional`, so a duplicate left half the import saved. Moving the annotation to `importNotes` fixed it.

### Q3. What is the difference between a JDK dynamic proxy and a CGLIB proxy?
- **What it is:** a JDK proxy implements the bean's interfaces. A CGLIB proxy is a generated subclass of the bean's class. Spring Boot uses CGLIB by default.
- **The goal:** wrap beans whether or not they have interfaces, and know the limits.
- **Notes example:** `NoteService` has no interface, so CGLIB subclasses it. A `final` method on it couldn't be overridden, so its transaction would silently vanish.

### Q4. Does `@Transactional` roll back on every exception?
- **What it is:** no. By default it rolls back on unchecked exceptions and commits on checked ones, unless you add `rollbackFor`.
- **The goal:** never leave half-finished changes behind.
- **Notes example:** `DuplicateNoteTitleException` extends `RuntimeException`, so a duplicate rolls back. `createNoteWithBackup` needs `rollbackFor = Exception.class` because `IOException` is checked.

## 7. Quick recap

- Spring hands other beans a proxy, a stand-in that runs extra behaviour and then calls your real object.
- AOP is the idea of writing that behaviour once; an aspect holds it, a pointcut picks the methods.
- Extra behaviour only runs when the call goes **through** the proxy. `this.method()` skips it.
- Put `@Transactional` on the public method called from outside, and let exceptions escape.
- Spring Boot builds proxies with CGLIB subclasses, so `private` and `final` methods can't be wrapped.

## 8. Next up

"Only an admin may delete a note" is another job that wraps many requests. Spring Security does it with a chain of checks in front of your controllers: [6.2 Spring Security basics](02-spring-security-basics.md).
