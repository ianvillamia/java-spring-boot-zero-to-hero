# Part 4 · Everyday Spring Boot Tools

Identification items for [learning/04-common-libraries](../learning/04-common-libraries). Format: see [README.md](README.md).

## required-args-constructor

- lesson: 4.1
- answer: `@RequiredArgsConstructor`
- aliases: `RequiredArgsConstructor`
- v1: Lombok annotation that writes a constructor with one parameter for each final field, which Spring then uses for constructor injection.
- v2: NoteService has private final NoteRepository and private final NoteTitleNormalizer, and you don't want to type the constructor yourself. Which Lombok annotation writes it?
- explanation: Spring injects through a class's only constructor, so the fields stay final and no @Autowired is needed.

## lombok-data

- lesson: 4.1
- answer: `@Data`
- v1: Lombok shortcut that writes getters, a setter for every field, and equals, hashCode and toString built from all fields.
- v2: You swap @Getter for one Lombok annotation on Note. Now setId exists, and a HashSet can't find a note after setContent. Which annotation did you add?
- explanation: It does too much for Note, where only the server should set id and createdAt. Use @Getter there, and records for DTOs.

## lombok-builder

- lesson: 4.1
- answer: `@Builder`
- v1: Lombok annotation that lets you create an object by naming each value, like .title(...).content(...), and then calling build().
- v2: NoteService should create a Note by naming the title and content, while the constructor still sets createdAt. Which Lombok annotation goes on the Note constructor?
- explanation: Put it on the constructor, not the class, so callers can only set what that constructor takes, never id or createdAt.

## mapstruct-mapper

- lesson: 4.2
- answer: `@Mapper`
- v1: MapStruct annotation on an interface: while the code compiles, MapStruct writes the class that copies fields between an entity and a DTO.
- v2: You declare interface NoteMapper { NoteResponse toResponse(Note note); } with componentModel = "spring" so NoteService can inject it. Which annotation goes on the interface?
- explanation: MapStruct writes NoteMapperImpl at build time, so a field it can't fill is a build error, not wrong JSON.

## mapstruct-mapping

- lesson: 4.2
- answer: `@Mapping`
- v1: MapStruct annotation on a mapper method that says where one target field gets its value when no source field has the same name.
- v2: NoteResponse gained updatedAt, Note has no such field, and ReportingPolicy.ERROR stops the build. Which annotation with target = "updatedAt" and source = "createdAt" fixes it?
- explanation: Only the exceptions need it. Every other field is still matched by name.

## annotation-processor

- lesson: 4.2
- answer: `annotation processor`
- v1: A plug-in for the Java compiler that reads annotations while javac runs and adds or writes code before the class files are saved. (two words)
- v2: During ./mvnw compile, Lombok adds getters to Note and MapStruct writes NoteMapperImpl, and neither runs while the app runs. What kind of compiler plug-in are they? (two words)
- explanation: Lombok edits the class being compiled; MapStruct writes a new .java file you can open. Both are gone at runtime.

## json-include

- lesson: 4.3
- answer: `@JsonInclude`
- aliases: `JsonInclude`
- v1: Jackson annotation that decides which fields get written; with Include.NON_NULL it leaves out every field whose value is null.
- v2: A note without a colour comes back with "color":null, and the front end wants that field left out. Which annotation goes on the NoteResponse record?
- explanation: Use it with NON_NULL on the record. For the whole app, spring.jackson.default-property-inclusion: non_null does the same.

## json-property

- lesson: 4.3
- answer: `@JsonProperty`
- aliases: `JsonProperty`
- v1: Jackson annotation that sets the JSON name of a field, so the Java name can differ from the name clients send and receive.
- v2: You renamed content to text in CreateNoteRequest, and now the "content" clients send is silently dropped. Which annotation keeps the JSON name "content"?
- explanation: JSON names follow Java names letter for letter, and unknown fields are ignored, so a rename can lose data in silence.

## swagger-ui

- lesson: 4.4
- answer: `Swagger UI`
- v1: The web page that draws an OpenAPI document and lets you send real requests to each endpoint from the browser. (two words)
- v2: You open http://localhost:8080/swagger-ui.html, click POST /notes, then Try it out and Execute. What is that page called? (two words)
- explanation: SpringDoc serves the OpenAPI JSON at /v3/api-docs, and this page fetches it and draws it.

## api-response

- lesson: 4.4
- answer: `@ApiResponse`
- aliases: `ApiResponse`
- v1: SpringDoc annotation that documents one HTTP status an endpoint returns, with a description and, if needed, the body type.
- v2: The docs say POST /notes answers 200, but it really answers 201, 400 and 409. Which annotation do you repeat on createNote, once per status?
- explanation: SpringDoc can't see a status chosen inside the method or by an exception handler, so list each one, with ProblemDetail for errors.
