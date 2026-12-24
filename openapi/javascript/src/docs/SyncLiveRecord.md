# SyncLiveRecord


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**kind** | **string** | Known today: calendar, subject, classMark, personalEvent, task. A device keeps what it does not know. | [default to undefined]
**record** | **string** | The id of the item, 1 to 512 bytes. | [default to undefined]
**version** | **number** |  | [default to undefined]
**fields** | **{ [key: string]: any; }** | By field name, with the values of &#x60;SyncFieldsByKind&#x60;. An absent field was never set, null was cleared. | [default to undefined]
**calendar** | [**CalendarForPublic**](CalendarForPublic.md) | Only on the kind &#x60;calendar&#x60;: what the server knows about the school calendar. Null when it no longer has it. | [optional] [default to undefined]

## Example

```typescript
import { SyncLiveRecord } from './api';

const instance: SyncLiveRecord = {
    kind,
    record,
    version,
    fields,
    calendar,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
