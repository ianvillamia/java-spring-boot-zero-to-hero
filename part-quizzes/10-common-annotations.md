# Part 10 · Common annotations — Part Quiz

Questions for [learning/10-common-annotations](../learning/10-common-annotations). Format: see [README.md](README.md).

## pq10-retention

- type: identification
- lesson: 10.1
- clue: Written on an annotation's own declaration, it decides whether the label survives until the app runs. Spring can read the labels on NoteService only because theirs are set to RUNTIME.
- answer: `@Retention`
- explanation: SOURCE labels, like Lombok's, vanish at compile time. CLASS, the default, stays in the .class file but is hidden from reflection. RUNTIME is readable while the app runs.

## pq10-target

- type: identification
- lesson: 10.1
- clue: The declaration label that lists where an annotation may be placed, such as methods only. It's why ./mvnw compile rejects @GetMapping on the NoteController class.
- answer: `@Target`
- explanation: The compiler checks it. @RequestMapping allows classes and methods, so it is the one that sets the shared /notes prefix.

## pq10-meta-annotation

- type: identification
- lesson: 10.1
- clue: An annotation placed on another annotation's declaration, like @Component on @Service. Spring follows these at any depth, so NoteService counts as a component.
- answer: `meta-annotation`
- aliases: `meta annotation`
- explanation: Plain reflection doesn't follow them: isAnnotationPresent(Component.class) is false for NoteService, while Spring's AnnotatedElementUtils finds it.

## pq10-what-an-annotation-does

- type: recall
- lesson: 10.1
- question: What does an annotation do on its own?
- model_answer: Nothing: it is metadata, a label. It only has an effect when something reads it: the compiler, an
  annotation processor like Lombok, or a framework like Spring. @Transactional on NoteService.createNote holds no
  transaction code; Spring's proxy reads it and does the work.
- key_points:
  - On its own it does nothing; it is a label
  - The compiler, an annotation processor or a framework gives it meaning

## pq10-service-counts-as-component

- type: recall
- lesson: 10.1
- question: Why does Spring treat NoteService, marked only @Service, as a @Component?
- model_answer: @Service is itself annotated with @Component, so @Component is a meta-annotation on it. Spring's
  scanner checks labels on labels, at any depth, so NoteService counts as a component and becomes a bean.
  @RestController works the same way: @Controller plus @ResponseBody.
- key_points:
  - @Service's own declaration carries @Component
  - Spring follows meta-annotations; plain reflection doesn't

## pq10-lombok-invisible-at-runtime

- type: recall
- lesson: 10.1
- question: Why can't Spring see Lombok's @Getter on Note while the app runs?
- model_answer: Lombok's labels are SOURCE: Lombok reads @Getter while compiling, writes the getters, and the label is
  dropped. javap finds @Entity in Note.class, because Hibernate reads it at runtime, but no @Getter. Only the getters
  Lombok wrote remain.
- key_points:
  - Lombok's labels are read while compiling, then dropped
  - Only RUNTIME labels like @Entity are left for frameworks

## pq10-custom-annotation

- type: recall
- lesson: 10.2
- question: What gives @LogExecutionTime its behavior in the Notes app?
- model_answer: A reader. TimingAspect's rule, @Around("@annotation(...)"), matches every method that carries the
  label, and times it. Before the rule looked for the label, putting it on createNote changed nothing, and getNote
  was still timed.
- key_points:
  - A custom annotation needs code that reads it
  - Here an aspect's @annotation(...) rule picks the labelled methods

## pq10-class-policy-goes-quiet

- type: recall
- lesson: 10.2
- question: Why did TimingAspect stop logging when @LogExecutionTime was left with the default CLASS policy?
- model_answer: The aspect binds the label as a parameter, @annotation(label), so Spring must hand over the
  annotation object while the app runs. A CLASS label is in the .class file but invisible to reflection, so the rule
  never matches. POST /notes still saved the note, with no error; the timing line just vanished.
- key_points:
  - Binding the label needs it at runtime, through reflection
  - CLASS hides it, so the rule silently never matches

## pq10-annotation-attribute

- type: recall
- lesson: 10.2
- question: How does TimingAspect read the warnAboveMs setting from @LogExecutionTime?
- model_answer: warnAboveMs is an attribute declared in the annotation like a method, with a default: long
  warnAboveMs() default 500. The rule names a parameter, @Around("@annotation(label)"), and the method takes
  LogExecutionTime label, so label.warnAboveMs() returns 200 for createNote.
- key_points:
  - Attributes are declared like methods, with an optional default
  - Name the label in the rule and add it as a method parameter

## pq10-response-status

- type: identification
- lesson: 10.3
- clue: On a NoteController method, it sets the success status the client gets, like 201 Created for POST /notes or 204 No Content for DELETE /notes/7.
- answer: `@ResponseStatus`
- explanation: Without it a successful handler answers 200 OK.

## pq10-path-variable

- type: identification
- lesson: 10.3
- clue: Binds the {id} part of GET /notes/{id} to the Long id parameter of getNote.
- answer: `@PathVariable`
- explanation: The path names one note. Optional filters like ?search=milk belong in query parameters instead.

## pq10-functional-interface

- type: identification
- lesson: 10.3
- clue: A plain Java label that makes the compiler check an interface has exactly one abstract method, so lambdas for it keep compiling.
- answer: `@FunctionalInterface`
- explanation: Like @Override, it turns a silent mistake into a compile error.

## pq10-http-methods

- type: recall
- lesson: 10.3
- question: What does each of the main HTTP methods mean?
- model_answer: GET reads and changes nothing. POST creates something or runs an action. PUT replaces a resource with
  the one sent. PATCH changes only the fields sent. DELETE removes it. In the Notes app: GET /notes/1, POST /notes,
  PUT /notes/1 and DELETE /notes/1.
- key_points:
  - GET reads; POST creates or runs an action
  - PUT replaces the whole resource; PATCH changes part of it
  - DELETE removes it

## pq10-405-vs-404

- type: recall
- lesson: 10.3
- question: When does Spring MVC answer 405 instead of 404?
- model_answer: No matching path gives 404, like GET /nots/1. A matching path with the wrong HTTP method gives 405
  Method Not Allowed, like PATCH /notes/1 in the Notes app.
- key_points:
  - 404: no path matches
  - 405: the path exists, but not for that method

## pq10-positive-needs-notnull

- type: recall
- lesson: 10.3
- question: Why does @Positive on a note's notebookId still need @NotNull?
- model_answer: Every constraint except the not-null family treats null as valid. @Positive on a missing notebookId
  passes. Presence is its own rule, so combine them: @NotNull @Positive Long notebookId.
- key_points:
  - @Positive treats null as valid
  - Presence is a separate rule, so add @NotNull

## pq10-enable-annotations

- type: recall
- lesson: 10.3
- question: What must be switched on before @Async, @Scheduled or @Cacheable have any effect?
- model_answer: The matching @Enable... annotation: @EnableAsync, @EnableScheduling or @EnableCaching. It registers
  the post-processor that reads the method labels and wraps the bean in a proxy. Without it, @Cacheable("notes") on
  NoteService.getNote is silently ignored.
- key_points:
  - Each needs its @Enable... annotation
  - The switch registers the reader that builds the proxy
  - Without it the labels are silently ignored
