---
id: todo-26-post-create
title: POST returns 201 with Location
track: 01-todo-app
order: 26
---

## Task

Add POST /todos. Validate the JSON body, create the todo, and answer 201 Created with a Location header that points at the new todo, and the todo in the body.

## Hint

@PostMapping, @Valid @RequestBody, ServletUriComponentsBuilder from the current request, and ResponseEntity.created.

## Answer

```java
@PostMapping
public ResponseEntity<TodoResponse> create(@Valid @RequestBody CreateTodoRequest request) {
    TodoResponse created = todoService.create(request);
    URI location = ServletUriComponentsBuilder.fromCurrentRequest()
            .path("/{id}")
            .buildAndExpand(created.id())
            .toUri();
    return ResponseEntity.created(location).body(created);
}
```

## Blanks

- `@PostMapping`
- `@Valid @RequestBody`
- `fromCurrentRequest`
- `buildAndExpand`
- `ResponseEntity.created(location)`
