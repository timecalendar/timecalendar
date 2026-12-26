# CalendarStatus


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**status** | [**CalendarStatusEnum**](CalendarStatusEnum.md) |  | [default to undefined]
**token** | **string** |  | [default to undefined]
**problem** | [**CalendarRefreshProblem**](CalendarRefreshProblem.md) | Only when the refresh of this calendar has failed for days and the reason is clear. Its classes are the last ones the server saved. | [optional] [default to undefined]

## Example

```typescript
import { CalendarStatus } from './api';

const instance: CalendarStatus = {
    status,
    token,
    problem,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
