---
id: todo-33-webmvc-test
title: "@WebMvcTest with MockMvc"
track: 01-todo-app
order: 33
---

## Task

Write a web slice test for TodoController, starting with the two imports that are new in Spring Boot 4. Replace TodoService with a Mockito mock and check that GET /todos/1 answers 200 with the todo's title in the JSON.

## Hint

@WebMvcTest for the one controller, an autowired MockMvc, @MockitoBean for the service, then perform, status and jsonPath.

## Answer

```java
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@WebMvcTest(TodoController.class)
class TodoControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private TodoService todoService;

    @Test
    void getByIdReturnsTheTodo() throws Exception {
        when(todoService.findById(1L))
                .thenReturn(new TodoResponse(1L, "Buy milk", false, null, null, null));

        mockMvc.perform(get("/todos/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Buy milk"));
    }
}
```

## Blanks

- `org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest`
- `@WebMvcTest(TodoController.class)`
- `@MockitoBean`
- `mockMvc.perform(get("/todos/1"))`
- `status().isOk()`
- `jsonPath("$.title")`
