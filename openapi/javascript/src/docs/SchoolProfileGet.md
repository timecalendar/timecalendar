# SchoolProfileGet


## Properties

Name | Type | Description | Notes
------------ | ------------- | ------------- | -------------
**campuses** | [**Array&lt;Campus&gt;**](Campus.md) | The exhaustive list of campuses of the school | [optional] [default to undefined]
**formations** | **Array&lt;string&gt;** | The formations the school is known for If should contain maximum 6 formations | [optional] [default to undefined]
**description** | **string** | The description of the school | [optional] [default to undefined]
**studentCount** | **number** | The number of students the school has | [optional] [default to undefined]
**domains** | **Array&lt;string&gt;** | The domains of study the school is known for If should contain maximum 5 domains | [optional] [default to undefined]
**excellenceTitle** | **string** | The title of the excellence of the school | [optional] [default to undefined]
**excellenceDescription** | **string** | A paragraph explaining why the school is known for the domains | [optional] [default to undefined]
**tags** | **Array&lt;string&gt;** | The tags of the school | [optional] [default to undefined]
**campusLocationContext** | **string** | The region where the school is located | [optional] [default to undefined]

## Example

```typescript
import { SchoolProfileGet } from './api';

const instance: SchoolProfileGet = {
    campuses,
    formations,
    description,
    studentCount,
    domains,
    excellenceTitle,
    excellenceDescription,
    tags,
    campusLocationContext,
};
```

[[Back to Model list]](../README.md#documentation-for-models) [[Back to API list]](../README.md#documentation-for-api-endpoints) [[Back to README]](../README.md)
