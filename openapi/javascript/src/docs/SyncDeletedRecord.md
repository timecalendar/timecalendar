# SyncDeletedRecord


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**kind** | **string** | Known today: calendar, subject, classMark, personalEvent, task, dateMark. A device keeps what it does not know. | [default to undefined]
**record** | **string** | The id of the item, 1 to 512 bytes. | [default to undefined]
**version** | **number** |  | [default to undefined]
**deleted** | **boolean** |  | [default to undefined]
**discarded** | **{ [key: string]: any; }** | The whole item as it was, when the deletion threw away a text the deleting device had not seen. An event and the tasks deleted with it all have it, or none. For 30 days. | [optional] [default to undefined]
**discardedVersions** | **{ [key: string]: number; }** | With &#x60;discarded&#x60;: by field name, the version that its value was written with. A field without one is not known. | [optional] [default to undefined]
**mergedInto** | **string** | For a calendar that was merged: the id that stays. | [optional] [default to undefined]

## Example

```typescript
import { SyncDeletedRecord } from './api';

const instance: SyncDeletedRecord = {
    kind,
    record,
    version,
    deleted,
    discarded,
    discardedVersions,
    mergedInto,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
