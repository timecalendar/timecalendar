# SyncCalendarsV1Response


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**calendars** | [**Array&lt;CalendarWithContent&gt;**](CalendarWithContent.md) | The calendars that were found and whose classes were saved. | [default to undefined]
**statuses** | [**Array&lt;CalendarStatus&gt;**](CalendarStatus.md) | One status per distinct token, in the order of the request. | [default to undefined]

## Example

```typescript
import { SyncCalendarsV1Response } from './api';

const instance: SyncCalendarsV1Response = {
    calendars,
    statuses,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
