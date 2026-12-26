# SyncChange


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**id** | **string** | Random, made when the student edits. Applied once. | [default to undefined]
**kind** | **string** | Known today: calendar, subject, classMark, personalEvent, task, dateMark. A device keeps what it does not know. | [default to undefined]
**record** | **string** | The id of the item, 1 to 512 bytes. | [default to undefined]
**at** | **string** | The time shown by the device at the edit. Null for a repair, which nobody typed. | [default to undefined]
**seen** | **number** | The counter the device had reached at the edit. | [default to undefined]
**replaces** | **Array&lt;string&gt;** | Ids of earlier changes this one replaces, the oldest first. The server reads the last 500. | [optional] [default to undefined]
**set** | **{ [key: string]: any; }** | One field, or all of them for a new item. By field name, with the values of &#x60;SyncFieldsByKind&#x60;. An absent field was never set, null was cleared. | [default to undefined]
**link** | **string** | Creating a calendar, or adding again one that the server no longer has: the token of the school calendar. Checked, never stored. | [optional] [default to undefined]
**_delete** | **boolean** |  | [default to undefined]
**withEvent** | **boolean** | Only for a task whose event the student deleted, and not the task itself. &#x60;at&#x60; is the time of its move to that event. When the task was moved later elsewhere, it stays, and the result is &#x60;older&#x60;. Ignored on any other change. | [optional] [default to undefined]
**tasks** | **Array&lt;string&gt;** | Only for an event: the ids of the tasks that the device showed on it, also when there are none. The server reads the first 500. A task of the event that is not in the list counts as not seen, and is offered back with the event. Without the list, only &#x60;seen&#x60; decides. Never a reason to refuse the change. Ignored on any other change. | [optional] [default to undefined]

## Example

```typescript
import { SyncChange } from './api';

const instance: SyncChange = {
    id,
    kind,
    record,
    at,
    seen,
    replaces,
    set,
    link,
    _delete,
    withEvent,
    tasks,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
