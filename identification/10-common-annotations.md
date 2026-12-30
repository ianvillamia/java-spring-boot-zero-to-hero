# Part 10 · Common annotations

Identification items for [learning/10-common-annotations](../learning/10-common-annotations). Format: see [README.md](README.md).

## retention

- lesson: 10.1
- answer: `@Retention`
- v1: Meta-annotation that says how long an annotation is kept: only in the source, in the class file, or at runtime where Spring can read it.
- v2: You wrote @LogExecutionTime for the Notes app and TimingAspect binds it as a parameter, but the timing line never shows. Which line, set to RUNTIME, did you leave off the annotation?
- explanation: Spring reads labels with reflection, which only works when they are kept until runtime.

## target

- lesson: 10.1
- answer: `@Target`
- v1: Meta-annotation that lists the places an annotation may be used, such as methods, fields or types.
- v2: ./mvnw compile fails with "annotation interface not applicable to this kind of declaration" after you put @GetMapping on the NoteController class. Which meta-annotation on @GetMapping causes that?
- explanation: The compiler checks it. @GetMapping allows methods only; @RequestMapping allows classes too.

## meta-annotation

- lesson: 10.1
- answer: `meta-annotation`
- aliases: `meta annotation`
- v1: An annotation written on another annotation's declaration, like @Target or @Retention.
- v2: NoteService has only @Service, yet component scanning registers it, because @Service's own declaration carries @Component. What do you call a label used that way?
- explanation: Spring follows them at any depth, which is why @Service counts as @Component. Plain reflection doesn't.

## reflection

- lesson: 10.1
- answer: `reflection`
- v1: Java's ability to look at classes, methods, fields and their annotations while the program runs.
- v2: NoteService.class.isAnnotationPresent(Component.class) prints false at startup. Which Java mechanism is that call using, the same one Spring uses to read labels while the app runs?
- explanation: It only sees RUNTIME labels, and only those written directly on the class or method.

## request-mapping

- lesson: 10.3
- answer: `@RequestMapping`
- v1: The general web annotation that maps URLs (and optionally HTTP methods) to a controller; on a class it sets a shared path prefix.
- v2: All of NoteController's endpoints start with /notes. Which annotation on the class sets that prefix once?
- explanation: @GetMapping, @PostMapping and the other shortcuts are composed from it.

## get-mapping

- lesson: 10.3
- answer: `@GetMapping`
- v1: Shortcut annotation that maps HTTP GET requests for a path to a handler method, used for reading.
- v2: Which annotation maps getNote(...) to GET /notes/{id}?
- explanation: Short for @RequestMapping(method = GET); a GET should never change anything.

## path-variable

- lesson: 10.3
- answer: `@PathVariable`
- v1: Binds a {placeholder} segment of the URL path to a method parameter.
- v2: For GET /notes/{id}, which annotation puts the 42 from /notes/42 into the Long id parameter?
- explanation: The path names one resource; optional filters belong in query parameters instead.

## request-param

- lesson: 10.3
- answer: `@RequestParam`
- v1: Binds one query-string parameter (after the ?) to a method parameter; required unless you say otherwise.
- v2: GET /notes?search=milk should hand the word milk to a String search parameter. Which annotation reads it?
- explanation: Good for filters and paging; add required = false for optional ones.

## not-blank

- lesson: 10.3
- answer: `@NotBlank`
- v1: Validation constraint for text that rejects null, the empty string, and text made only of spaces.
- v2: A note's title must contain real text: "", "   " and null must all fail validation. Which single constraint goes on the field?
- explanation: Stricter than @NotNull (which allows "") and @NotEmpty (which allows spaces); the usual choice for required text.

## json-ignore

- lesson: 10.3
- answer: `@JsonIgnore`
- v1: Jackson annotation that leaves a field or getter out of the JSON completely.
- v2: NoteResponse has an isEmpty() helper for Java code, and it shows up as "empty" in the JSON clients get. Which Jackson annotation hides it?
- explanation: Jackson writes every getter-style method it finds; this tells it "not a JSON field".
