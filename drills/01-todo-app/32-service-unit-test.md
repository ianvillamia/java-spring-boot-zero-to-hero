---
id: todo-32-service-unit-test
title: Service unit test with Mockito
track: 01-todo-app
order: 32
---

## Task

Write a plain unit test for TodoService with Mockito and no Spring. Mock the repository and the mapper, let Mockito build the service, and check that findById throws TodoNotFoundException for an unknown id.

## Hint

The Mockito JUnit extension, @Mock for both dependencies, @InjectMocks for the service, an empty Optional, and AssertJ's assertThatThrownBy.

## Answer

```java
@ExtendWith(MockitoExtension.class)
class TodoServiceTest {

    @Mock
    private TodoRepository todoRepository;

    @Mock
    private TodoMapper todoMapper;

    @InjectMocks
    private TodoService todoService;

    @Test
    void findByIdThrowsWhenTodoIsMissing() {
        when(todoRepository.findById(42L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> todoService.findById(42L))
                .isInstanceOf(TodoNotFoundException.class)
                .hasMessageContaining("42");
    }
}
```

## Blanks

- `@ExtendWith(MockitoExtension.class)`
- `@Mock`
- `@InjectMocks`
- `thenReturn(Optional.empty())`
- `assertThatThrownBy`
- `isInstanceOf`
