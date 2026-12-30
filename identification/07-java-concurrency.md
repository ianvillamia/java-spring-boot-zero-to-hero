# Part 7 · Java concurrency

Identification items for [learning/07-java-concurrency](../learning/07-java-concurrency). Format: see [README.md](README.md).

## race-condition

- lesson: 7.3
- answer: `race condition`
- v1: A bug where the result depends on the timing of threads that read and write the same shared data at the same time. (two words)
- v2: Two threads each read a balance of 100, add 50 and write 150, so one deposit is lost. What is this bug called? (two words)
- explanation: count++ is read, change, write, not one step; protect it with a lock or an atomic class.

## synchronized

- lesson: 7.4
- answer: `synchronized`
- v1: The Java keyword that lets only one thread at a time run a block or method guarded by the same object's lock.
- v2: deposit() must never run in two threads at once on the same Account object, using the simplest built-in keyword. Which keyword do you add to the method?
- explanation: Simple and safe, but a waiting thread can't time out, and on Java 21 it pins virtual threads that block inside it.

## reentrant-lock

- lesson: 7.4
- answer: `ReentrantLock`
- v1: The explicit lock class from java.util.concurrent.locks, with lock(), unlock() in a finally block, and tryLock with a timeout.
- v2: You need a lock that gives up after 2 seconds instead of waiting forever. Which class offers tryLock(2, TimeUnit.SECONDS)?
- explanation: More flexible than the built-in keyword, but you must always unlock in a finally block.

## volatile

- lesson: 7.5
- answer: `volatile`
- v1: The field keyword that makes every write visible to other threads right away, without making compound actions atomic.
- v2: A worker loop checks a boolean running flag that another thread sets to false, but the loop never stops. Which keyword on the field fixes the visibility?
- explanation: It solves visibility, not atomicity: count++ on such a field is still a race.

## atomic-long

- lesson: 7.6
- answer: `AtomicLong`
- v1: A lock-free class holding one long number that threads can update safely with incrementAndGet or compareAndSet.
- v2: You need a thread-safe counter of processed transfers, as a long, without synchronized. Which java.util.concurrent.atomic class do you use?
- explanation: It uses compare-and-set instructions, so updates are atomic without any lock.

## concurrent-hash-map

- lesson: 7.7
- answer: `ConcurrentHashMap`
- v1: The thread-safe Map that lets many threads read and write at once without locking the whole map, with atomic methods like merge and computeIfAbsent.
- v2: Several request threads update a shared map of exchange rates and a plain HashMap gets corrupted. Which map class do you switch to?
- explanation: Use its atomic methods, like merge and compute, rather than a get followed by a put.

## executor-service

- lesson: 7.9
- answer: `ExecutorService`
- v1: The interface for a managed pool of threads that you submit tasks to, instead of creating a new Thread for every job.
- v2: You create a pool with Executors.newFixedThreadPool(4) and submit statement-generation tasks to it. What type does that factory method return?
- explanation: Pools reuse threads and cap how many run at once; always shut them down when you are done.

## completable-future

- lesson: 7.10
- answer: `CompletableFuture`
- v1: A Future you can chain with supplyAsync, thenApply, thenCombine and exceptionally, without blocking on get().
- v2: You fetch the balance and the recent transactions at the same time and combine them once both are done. Which class with supplyAsync and thenCombine do you use?
- explanation: It composes async steps and their errors; pass your own executor for blocking work.

## virtual-threads

- lesson: 7.11
- answer: `virtual threads`
- aliases: `virtual thread`
- v1: Java 21's lightweight threads managed by the JVM; when one blocks on I/O it steps off its carrier thread, so thousands can wait cheaply. (two words)
- v2: Setting spring.threads.virtual.enabled=true lets Tomcat run each request on one of these cheap, JVM-managed threads. What are they called? (two words)
- explanation: Great for blocking I/O, but they don't make CPU work faster, and the database pool still limits real concurrency.

## deadlock

- lesson: 7.4
- answer: `deadlock`
- v1: Two or more threads each hold a lock the other one needs, so all of them wait forever.
- v2: Transfer A to B locks A then B, while transfer B to A locks B then A, and both threads freeze for good. What is this called?
- explanation: Always take locks in the same order, for example by account number, to prevent it.
