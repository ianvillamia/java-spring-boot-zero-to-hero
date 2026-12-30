# Part 7 · Java concurrency — Part Quiz

Questions for [learning/07-java-concurrency](../learning/07-java-concurrency). Format: see [README.md](README.md).

## pq7-heap-vs-stack

- type: recall
- lesson: 7.1
- question: Threads in one process share some memory and keep some to themselves. How is that memory split?
- model_answer: All threads share the heap, where the objects live. Each thread has its own stack, with its local
  variables and method calls.
- key_points:
  - Shared: the heap (objects)
  - Private: each thread's stack (locals, method calls)

## pq7-thread-order

- type: recall
- lesson: 7.1
- question: Why is the order of steps between threads unpredictable?
- model_answer: The OS scheduler decides which thread runs on which core and for how long, and can pause a thread
  between any two machine steps. The order can change every run, so never rely on "thread A will surely be first".
- key_points:
  - The OS scheduler switches threads at any moment
  - Never rely on a fixed order between threads

## pq7-interrupted-exception

- type: identification
- lesson: 7.2
- clue: The checked exception a waiting call like sleep or join throws when another thread politely asks this one to stop with interrupt(); never swallow it.
- answer: `InterruptedException`
- explanation: Swallowing it hides the stop request; restore the flag or let it propagate.

## pq7-what-is-race

- type: recall
- lesson: 7.3
- question: What is a race condition?
- model_answer: A bug where the result depends on the exact timing of two or more threads. The same code can give
  different answers on different runs because the threads raced each other differently.
- key_points:
  - The result depends on how threads interleave
  - Same code, different runs, different answers

## pq7-race-condition

- type: recall
- lesson: 7.3
- question: What are the two classic shapes of a race condition?
- model_answer: Read-modify-write, like balance = balance.add(x): two threads read the same old value and one update is
  lost. Check-then-act, like "if there is enough, subtract": both threads pass the check before either acts, so a rule
  breaks, such as two withdrawals that both succeed.
- key_points:
  - Read-modify-write: one update is lost
  - Check-then-act: both pass the check and the rule breaks

## pq7-reentrant-lock

- type: identification
- lesson: 7.4
- clue: The lock class that adds tryLock with timeouts, interruptible waiting and fairness on top of what synchronized offers; always release it in a finally block.
- answer: `ReentrantLock`
- explanation: Like synchronized, it only works inside one process; database balances need database locks.

## pq7-deadlock

- type: recall
- lesson: 7.4
- question: What are two ways to prevent a deadlock?
- model_answer: A global lock order: every thread takes locks in the same order, for example the account with the
  smaller number first, so no cycle can form. Or a timeout: with tryLock and a time limit, a thread that can't get the
  second lock gives up, releases the first and tries again later.
- key_points:
  - A global lock order, so no cycle can form
  - Timeouts with tryLock: give up, release, retry

## pq7-volatile

- type: identification
- lesson: 7.5
- clue: The Java keyword on a field that guarantees every thread sees the latest write (and ordering around it) but does not make read-modify-write atomic. Good for flags.
- answer: `volatile`
- explanation: Use it for stop flags and for swapping in new immutable objects; counters still need a lock or an atomic class.

## pq7-concurrent-hash-map

- type: identification
- lesson: 7.7
- clue: The map that reads without locks and locks only one bucket per write, with compute, merge and putIfAbsent for atomic read-modify-write.
- answer: `ConcurrentHashMap`
- explanation: A plain HashMap with several writing threads loses entries and can break during a resize.

## pq7-copy-on-write

- type: identification
- lesson: 7.8
- clue: A list that copies its whole array on every change, so reads need no lock and loops see a snapshot; good for small, read-mostly lists like listeners.
- answer: `CopyOnWriteArrayList`
- explanation: Every write copies the array, so it suits lists that change rarely.

## pq7-thread-pool-growth

- type: recall
- lesson: 7.9
- question: As a ThreadPoolExecutor gets busier, what does it do with each new task?
- model_answer: It starts threads up to the core size, then puts tasks in the queue, then, once the queue is full, adds
  threads up to the maximum size. After that it rejects new tasks.
- key_points:
  - Core threads first, then the queue
  - Then extra threads up to the maximum, then reject

## pq7-shutdown-pool

- type: recall
- lesson: 7.9
- question: How do you shut a thread pool down?
- model_answer: Call shutdown() to stop accepting new tasks and finish what's already there, wait with awaitTermination,
  then shutdownNow() to interrupt anything still running. Since Java 19, close() (try-with-resources) shuts down and
  waits.
- key_points:
  - shutdown() then awaitTermination, then shutdownNow() if needed
  - close() (try-with-resources) shuts down and waits

## pq7-completable-future

- type: identification
- lesson: 7.10
- clue: The class for building async pipelines with thenApply, thenCompose, thenCombine, allOf and exceptionally, waiting only once at the end with join().
- answer: `CompletableFuture`
- explanation: Pass your own executor for blocking work and always set a timeout with orTimeout.

## pq7-virtual-threads

- type: recall
- lesson: 7.11
- question: What kind of work do Java 21 virtual threads help with?
- model_answer: Work that waits, like blocking I/O to a database or a partner API. A blocked virtual thread unmounts from
  its carrier thread, so waiting is almost free. They don't make CPU-heavy work faster.
- key_points:
  - Waiting (blocking I/O), not CPU-heavy work
  - A blocked virtual thread unmounts and frees its carrier

## pq7-use-virtual-threads

- type: recall
- lesson: 7.11
- question: How should you use virtual threads?
- model_answer: Create one new virtual thread per task; never pool them. Limit scarce resources like a partner API with
  a Semaphore, because cheap threads no longer cap how much runs at once.
- key_points:
  - One new virtual thread per task, never a pool
  - Limit scarce resources with a Semaphore

## pq7-spring-thread-locals

- type: recall
- lesson: 7.12
- question: Why don't the transaction and security context follow work to an @Async or executor thread?
- model_answer: Spring keeps the transaction, the security context and the request in ThreadLocals, where each thread
  has its own value. The other thread starts with its own, empty ThreadLocals, so none of them come along.
- key_points:
  - They live in ThreadLocals: one value per thread
  - The other thread's ThreadLocals are empty
