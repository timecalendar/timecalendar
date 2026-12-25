# SyncDeleteChange


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | Random, made when the student edits. Applied once. | [default to undefined]
**kind** | **string** | Known today: calendar, subject, classMark, personalEvent, task, dateMark. A device keeps what it does not know. | [default to undefined]
**record** | **string** | The id of the item, 1 to 512 bytes. | [default to undefined]
**at** | **string** | The time shown by the device at the edit. Null for a repair, which nobody typed. | [default to undefined]
**seen** | **number** | The counter the device had reached at the edit. | [default to undefined]
**replaces** | **Array&lt;string&gt;** | Ids of earlier changes this one replaces, the oldest first. The server reads the last 500. | [optional] [default to undefined]
**_delete** | **boolean** |  | [default to undefined]

## Example

```typescript
import { SyncDeleteChange } from './api';

const instance: SyncDeleteChange = {
    id,
    kind,
    record,
    at,
    seen,
    replaces,
    _delete,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
