# Part 6 · Mid level

Identification items for [learning/06-mid-level](../learning/06-mid-level). Format: see [README.md](README.md).

## proxy

- lesson: 6.1
- answer: `proxy`
- aliases: `AOP proxy`, `CGLIB proxy`
- v1: The stand-in object Spring puts in front of a bean so extra behaviour, like a transaction or a timer, runs before and after the real method. (one word)
- v2: NoteController thinks it holds NoteService, but the object's class name ends in $$SpringCGLIB$$0 and it starts a transaction before calling your code. What is that stand-in called? (one word)
- explanation: @Transactional, @Cacheable, @Async and @PreAuthorize all work this way, which is why calls must come in through the bean, not through this.

## self-invocation

- lesson: 6.1
- answer: `self-invocation`
- v1: The trap where a method calls another method of the same class through this, skipping the wrapper, so annotations like @Transactional are silently ignored. (hyphenated)
- v2: NoteService.importNotes calls this.saveAll, and only saveAll has @Transactional, so a duplicate title leaves half the import saved. What is this problem called? (hyphenated)
- explanation: The call never passes through the proxy. Annotate the method called from outside, or move the other method to another bean.

## security-filter-chain

- lesson: 6.2
- answer: `SecurityFilterChain`
- v1: The Spring Security bean, built from HttpSecurity, that says which URLs need which role and how users prove who they are.
- v2: In SecurityConfig you write a @Bean method that takes HttpSecurity, lets only ADMIN delete notes and turns on HTTP Basic. What type does the method return?
- explanation: It's the one place that decides who may call what. Spring Security runs it before NoteController, and the first matching rule wins.

## pre-authorize

- lesson: 6.2
- answer: `@PreAuthorize`
- v1: Method security annotation that checks a rule, such as hasRole('ADMIN'), before the method body is allowed to run.
- v2: You want "only admins may delete a note" written right on NoteService.deleteNote, not only in the URL rules. Which annotation do you use?
- explanation: It needs @EnableMethodSecurity and works through a proxy, so a call on this skips it. A catch-all exception handler can turn its refusal into a 500.

## bcrypt-password-encoder

- lesson: 6.2
- answer: `BCryptPasswordEncoder`
- v1: The standard PasswordEncoder implementation that stores passwords as slow, salted, one-way hashes.
- v2: The passwords of the Notes app's users, ana and admin, must never be stored as plain text. Which encoder class do you return from the PasswordEncoder @Bean method?
- explanation: A hash can't be turned back into the password, and each one gets its own salt. On sign-in, Spring hashes what you sent and compares.

## jwt

- lesson: 6.2
- answer: `JWT`
- aliases: `JSON Web Token`
- v1: A signed token the client sends in the Authorization: Bearer header on every request, so a stateless API knows who is calling. (acronym)
- v2: A bigger Notes app signs users in once and hands back a token holding "sub": "ana" and her roles, signed by the login service. What kind of token is it? (acronym)
- explanation: Anyone can read its payload, so it holds no secrets. Only the login service can sign it, and it should expire quickly in case it's stolen.

## actuator

- lesson: 6.4
- answer: `Actuator`
- aliases: `Spring Boot Actuator`
- v1: The Spring Boot module that adds ready-made endpoints for health checks, metrics and information about the running app.
- v2: A platform needs a URL to ask "is the Notes app up?", and you want request counts for /notes without writing those endpoints yourself. Which Boot module do you add?
- explanation: Expose only what you use, like health and metrics. Keep health open and put everything else behind the ADMIN role.

## cacheable

- lesson: 6.5
- answer: `@Cacheable`
- v1: Stores a method's result under its arguments, so the next call with the same arguments returns the stored result without running the method.
- v2: Every GET /notes/1 runs the same SELECT. Which annotation on NoteService.getNote lets the second request skip the method and its SQL?
- explanation: It needs @EnableCaching and the cache starter. Pair it with @CacheEvict on every write, or users see stale notes.

## async

- lesson: 6.6
- answer: `@Async`
- v1: Makes a method run on another thread from a task executor, so the caller gets control back immediately.
- v2: Sending the new-note notification takes 3 seconds, and POST /notes shouldn't wait for it. Which annotation goes on NotificationService.noteCreated?
- explanation: It needs @EnableAsync and works through a proxy. The method should return void and catch and log its own errors.

## scheduled

- lesson: 6.6
- answer: `@Scheduled`
- v1: Runs a method automatically on a timer: at a fixed rate, with a fixed delay, or from a cron expression.
- v2: Empty notes older than 30 days must be deleted every night at 3 a.m. with cron = "0 0 3 * * *". Which annotation goes on NoteCleanupJob.removeOldEmptyNotes?
- explanation: It needs @EnableScheduling. Set a zone, and remember that every copy of the app runs the timer.
