# CreateMigrationReportDto


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**datasets** | **{ [key: string]: any; }** |  | [default to undefined]
**errors** | **Array&lt;{ [key: string]: any; }&gt;** |  | [default to undefined]
**reportId** | **string** |  | [default to undefined]
**schemaVersion** | **number** |  | [default to undefined]
**platform** | **string** |  | [default to undefined]
**targetAppVersion** | **string** |  | [default to undefined]
**targetBuild** | **string** |  | [default to undefined]
**sourceAppVersion** | **string** |  | [optional] [default to undefined]
**sourceDatabaseVersion** | **number** |  | [optional] [default to undefined]
**osMajorVersion** | **number** |  | [default to undefined]
**startedAt** | **string** |  | [default to undefined]
**completedAt** | **string** |  | [default to undefined]
**durationMs** | **number** |  | [default to undefined]
**attemptCount** | **number** |  | [default to undefined]
**outcome** | **string** |  | [default to undefined]
**reason** | **string** |  | [default to undefined]
**examplesTruncated** | **boolean** |  | [default to undefined]
**calendarIds** | **Array&lt;string&gt;** |  | [default to undefined]
**calendarIdsTruncated** | **boolean** |  | [default to undefined]

## Example

```typescript
import { CreateMigrationReportDto } from './api';

const instance: CreateMigrationReportDto = {
    datasets,
    errors,
    reportId,
    schemaVersion,
    platform,
    targetAppVersion,
    targetBuild,
    sourceAppVersion,
    sourceDatabaseVersion,
    osMajorVersion,
    startedAt,
    completedAt,
    durationMs,
    attemptCount,
    outcome,
    reason,
    examplesTruncated,
    calendarIds,
    calendarIdsTruncated,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
