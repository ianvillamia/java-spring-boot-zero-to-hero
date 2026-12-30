# Part 4 · Everyday Spring Boot Tools — Part Quiz

Questions for [learning/04-common-libraries](../learning/04-common-libraries). Format: see [README.md](README.md).

## pq4-required-args-constructor

- type: identification
- lesson: 4.1
- clue: The Lombok annotation on NoteService that writes a constructor with one parameter per final field, so Spring injects NoteRepository with no hand-written constructor.
- answer: `@RequiredArgsConstructor`
- aliases: `RequiredArgsConstructor`
- explanation: Lombok writes the constructor while compiling. Spring still uses plain constructor injection, and the fields stay final.

## pq4-annotation-processor

- type: identification
- lesson: 4.1
- clue: A plug-in for the Java compiler that reads annotations while javac runs and adds code before the class file is written. Lombok works this way, and so does the mapping library from lesson 4.2. (two words)
- answer: `annotation processor`
- explanation: The code exists only in the compiled Note.class, so the running app just sees plain methods.

## pq4-no-data-on-entities

- type: recall
- lesson: 4.1
- question: Why does the course keep Lombok's @Data off the Note class?
- model_answer: @Data adds a setter for every field, so setId and setCreatedAt come back and any code can change what
  only the server should set. It also builds hashCode from every field, so after setContent a HashSet can no longer
  find the note.
- key_points:
  - Setters for id and createdAt come back
  - hashCode changes whenever a field changes
  - A HashSet then loses the note

## pq4-entity-instead-of-data

- type: recall
- lesson: 4.1
- question: What does the course put on the Note class instead of @Data?
- model_answer: @Getter, which writes getId(), getTitle(), getContent() and getCreatedAt() and no setters, so only
  the server sets a note's id and date. When callers should name each value, @Builder goes on the Note constructor.
- key_points:
  - @Getter: read access, no setters
  - Only the server sets id and createdAt
  - @Builder on the constructor when callers name values

## pq4-builder-on-constructor

- type: recall
- lesson: 4.1
- question: Why does @Builder go on the Note constructor instead of on the class?
- model_answer: On the constructor, the builder can only set what that constructor takes, so no caller can pick an id
  or createdAt, and build() still sets createdAt. On the class, Lombok wants a constructor for every field, which
  Note doesn't have, so the build fails.
- key_points:
  - The builder can only set the constructor's parameters
  - build() runs the constructor, so createdAt is set
  - On the class it needs an all-fields constructor

## pq4-records-or-lombok

- type: recall
- lesson: 4.1
- question: When should a Notes app class be a record instead of a Lombok class?
- model_answer: When its data is created once and never changes, like CreateNoteRequest and NoteResponse. Java writes the
  constructor, accessors, equals, hashCode and toString with no library. Keep Lombok for classes that can't be records,
  like Note, which JPA creates empty and then fills.
- key_points:
  - Records for data created once and never changed
  - CreateNoteRequest and NoteResponse are records
  - Lombok only for classes that can't be records, like Note

## pq4-mapstruct

- type: identification
- lesson: 4.2
- clue: The library that writes entity-to-DTO copying code while the Notes app compiles: you declare the NoteMapper interface, and it generates NoteMapperImpl.
- answer: `MapStruct`
- explanation: It matches fields by name and uses no reflection, so the generated class is as fast as hand-written code.

## pq4-mapper-by-name

- type: recall
- lesson: 4.2
- question: Why is a generated NoteMapper safer than copying fields by hand in NoteResponse.from(note)?
- model_answer: It matches fields by name, not by position. By hand, two String arguments can swap places and still
  compile, which is how the colour came back as the content with a 201. The generated code pairs color with getColor().
- key_points:
  - Fields are matched by name, not position
  - Swapped String arguments compile without a warning
  - The generated code pairs each field with its own getter

## pq4-component-model

- type: recall
- lesson: 4.2
- question: What does componentModel = "spring" do for NoteMapper?
- model_answer: It puts @Component on the generated NoteMapperImpl, so Spring creates one bean and NoteService can take
  NoteMapper through its constructor. Without it, the class is written but isn't a bean, and startup fails because no
  bean of type NoteMapper exists.
- key_points:
  - The generated class becomes a Spring bean
  - NoteService injects NoteMapper like any dependency
  - Without it, startup fails: no NoteMapper bean

## pq4-unmapped-target

- type: recall
- lesson: 4.2
- question: What changes when NoteMapper sets unmappedTargetPolicy = ReportingPolicy.ERROR?
- model_answer: By default, a NoteResponse field with no source on Note only causes a warning, and it is null in every
  response. With ERROR, the build fails until you map it, for example with @Mapping(target = "updatedAt", source =
  "createdAt").
- key_points:
  - Default: a warning, and the field is always null
  - ERROR: the build fails instead
  - Fix it with @Mapping or a matching field on Note

## pq4-jackson

- type: identification
- lesson: 4.3
- clue: The JSON library Spring Boot puts behind every @RestController: it turns a returned NoteResponse into JSON text, and a request body into a CreateNoteRequest.
- answer: `Jackson`
- explanation: Spring Boot 4 uses version 3, whose classes live in tools.jackson. Its annotations keep the com.fasterxml.jackson.annotation package.

## pq4-json-ignore

- type: identification
- lesson: 4.3
- clue: The annotation on NoteResponse's isEmpty() helper that keeps it out of the JSON, so clients stop seeing "empty":false while Java code can still call it.
- answer: `@JsonIgnore`
- aliases: `JsonIgnore`
- explanation: Any public isSomething() or getSomething() method looks like a field to the JSON library, so helpers leak into the API.

## pq4-unknown-json

- type: recall
- lesson: 4.3
- question: What happens to a JSON field that CreateNoteRequest doesn't have?
- model_answer: Spring Boot sets up the JSON library to ignore unknown fields, so it is skipped with no error. That stops
  clients from slipping in extra fields, but a misspelled or renamed field is lost in silence too. Setting
  fail-on-unknown-properties: true answers 400 instead.
- key_points:
  - Unknown fields are ignored, with no error
  - A misspelled or renamed field is lost in silence
  - fail-on-unknown-properties: true turns it into a 400

## pq4-json-rename

- type: recall
- lesson: 4.3
- question: You rename content to text in CreateNoteRequest. How do you keep the JSON name content for clients?
- model_answer: Put @JsonProperty("content") on the text component. Java calls it text, the JSON still calls it content,
  and clients never notice. Without it, the clients' content matches no field, is ignored, and the note is saved with
  no text.
- key_points:
  - @JsonProperty("content") on the renamed component
  - JSON names follow Java names letter for letter
  - Without it, the text is dropped in silence

## pq4-json-times

- type: recall
- lesson: 4.3
- question: Why does @JsonFormat(pattern = "yyyy-MM-dd HH:mm") on an Instant make POST /notes answer 500?
- model_answer: An Instant is a moment with no time zone, but the pattern needs a calendar date and a clock time, which
  depend on one. Writing the response fails after the note is already saved, so a retry gets 409. Keep the default
  ISO-8601 text, or add timezone = "UTC".
- key_points:
  - An Instant has no time zone; the pattern needs one
  - It fails after the save, so a retry gets 409
  - Keep ISO-8601, or add timezone = "UTC"

## pq4-api-response

- type: identification
- lesson: 4.4
- clue: The SpringDoc annotation you repeat on createNote, once per status code, so the docs list 201, 400 and 409 instead of a single 200.
- answer: `@ApiResponse`
- aliases: `ApiResponse`
- explanation: Give the 400 and 409 a ProblemDetail body with content = @Content(...), or the docs claim errors send a NoteResponse.

## pq4-openapi-vs-swagger

- type: recall
- lesson: 4.4
- question: What is the difference between OpenAPI and Swagger UI?
- model_answer: OpenAPI is a standard format that describes a REST API; the Notes API serves its document at
  /v3/api-docs. Swagger UI is a web page at /swagger-ui.html that draws that document and has a Try it out button
  for each endpoint, like POST /notes.
- key_points:
  - OpenAPI: the standard document, at /v3/api-docs
  - Swagger UI: the page that draws it and can send requests

## pq4-springdoc-source

- type: recall
- lesson: 4.4
- question: Where does SpringDoc get what it writes in the Notes API's OpenAPI document?
- model_answer: From the running code: Spring MVC's table of endpoints, each method's parameters and return type, the
  DTO fields with their JSON names, and validation rules, so @NotBlank becomes required and @Size(max = 100) becomes
  maxLength. Your @Operation details go on top.
- key_points:
  - Spring MVC's endpoints and each method's signature
  - DTO fields, with the JSON names
  - Validation rules become required and maxLength

## pq4-wrong-status

- type: recall
- lesson: 4.4
- question: Why did SpringDoc first document POST /notes as answering 200 instead of 201?
- model_answer: It reads method signatures. ResponseEntity<NoteResponse> says what comes back, not which status:
  HttpStatus.CREATED is chosen inside the method while it runs. The 400 and 409 from GlobalExceptionHandler are
  invisible too, so each real status must be listed by hand.
- key_points:
  - SpringDoc only sees the method signature
  - The 201 is chosen at runtime, inside the method
  - Errors from the exception handler are invisible too

## pq4-docs-off-in-prod

- type: recall
- lesson: 4.4
- question: How do you turn the Notes API docs off in production?
- model_answer: Set springdoc.api-docs.enabled: false and springdoc.swagger-ui.enabled: false in application-prod.yml,
  then start the app with the prod profile. Both URLs answer 404. Public docs show everyone, attackers included,
  exactly what the API offers.
- key_points:
  - Turn off api-docs and swagger-ui in application-prod.yml
  - Start with the prod profile; both URLs answer 404
  - Public docs tell attackers what the API offers
