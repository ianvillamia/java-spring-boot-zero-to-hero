---
id: todo-15-mapstruct-mapper
title: MapStruct mapper
track: 01-todo-app
order: 15
---

## Task

Write the same TodoMapper with MapStruct instead of by hand, as a Spring bean. Leave done alone when creating a Todo, and copy an UpdateTodoRequest onto an existing Todo.

## Hint

A @Mapper interface with the spring component model, @Mapping with ignore for done, and @MappingTarget on the Todo being updated.

## Answer

```java
package com.example.todo.todo;

import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingTarget;

@Mapper(componentModel = "spring")
public interface TodoMapper {

    TodoResponse toResponse(Todo todo);

    @Mapping(target = "done", ignore = true)
    Todo toEntity(CreateTodoRequest request);

    void update(UpdateTodoRequest request, @MappingTarget Todo todo);
}
```

## Blanks

- `@Mapper(componentModel = "spring")`
- `interface`
- `@Mapping(target = "done", ignore = true)`
- `@MappingTarget`
