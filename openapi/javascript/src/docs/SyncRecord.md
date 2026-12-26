# SyncRecord


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**kind** | **string** | Known today: calendar, subject, classMark, personalEvent, task, dateMark. A device keeps what it does not know. | [default to undefined]
**record** | **string** | The id of the item, 1 to 512 bytes. | [default to undefined]
**version** | **number** |  | [default to undefined]
**fields** | **{ [key: string]: any; }** | By field name, with the values of &#x60;SyncFieldsByKind&#x60;. An absent field was never set, null was cleared. | [default to undefined]
**calendar** | [**CalendarOnServer**](CalendarOnServer.md) |  | [optional] [default to undefined]
**deleted** | **boolean** |  | [default to undefined]
**discarded** | **{ [key: string]: any; }** | The whole item as it was, when the deletion threw away a text the deleting device had not seen. An event and the tasks deleted with it all have it, or none. For 30 days. | [optional] [default to undefined]
**discardedVersions** | **{ [key: string]: number; }** | With &#x60;discarded&#x60;: by field name, the version that its value was written with. A field without one is not known. | [optional] [default to undefined]
**mergedInto** | **string** | For a calendar that was merged: the id that stays. | [optional] [default to undefined]

## Example

```typescript
import { SyncRecord } from './api';

const instance: SyncRecord = {
    kind,
    record,
    version,
    fields,
    calendar,
    deleted,
    discarded,
    discardedVersions,
    mergedInto,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
