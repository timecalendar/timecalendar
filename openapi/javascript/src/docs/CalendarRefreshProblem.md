# CalendarRefreshProblem


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**state** | [**CalendarRefreshProblemStateEnum**](CalendarRefreshProblemStateEnum.md) |  | [default to undefined]
**since** | **string** | The last time that this link, or this site when it is silent, gave classes. | [default to undefined]
**isEmpty** | **boolean** | The link still opens and holds no class. That can also be the end of the classes: say it with words that stay true then. | [default to undefined]
**needsNewLink** | **boolean** | A new link can help. False while the school is closed and only waiting helps. | [default to undefined]

## Example

```typescript
import { CalendarRefreshProblem } from './api';

const instance: CalendarRefreshProblem = {
    state,
    since,
    isEmpty,
    needsNewLink,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
