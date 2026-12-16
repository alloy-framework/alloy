export type PrimitiveType = "string" | "i64" | "u64" | "f64" | "bool";

export type TypeRef =
  | PrimitiveType
  | { model: string }
  | { enum: string }
  | { list: TypeRef }
  | { map: TypeRef };

export interface EnumVariantSpec {
  name: string;
  wireValue: string;
  doc?: string;
}

export interface EnumSpec {
  name: string;
  doc?: string;
  variants: EnumVariantSpec[];
}

export interface FieldSpec {
  name: string;
  type: TypeRef;
  optional?: boolean;
  doc?: string;
}

export interface ModelSpec {
  name: string;
  doc?: string;
  fields: FieldSpec[];
}

export interface ErrorFieldSpec {
  name: string;
  type: TypeRef;
}

export interface ErrorVariantSpec {
  name: string;
  kind: "unit" | "tuple" | "struct";
  message: string;
  doc?: string;
  payload?: TypeRef;
  fields?: ErrorFieldSpec[];
  role?: "invalid_input" | "transport" | "not_found";
}

export interface OperationParamSpec {
  name: string;
  type: PrimitiveType;
  optional?: boolean;
  doc?: string;
}

export interface OperationSpec {
  name: string;
  doc?: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  pathParams?: OperationParamSpec[];
  queryParams?: OperationParamSpec[];
  requestBody?: TypeRef;
  responseBody?: TypeRef;
}

export interface ServiceSpec {
  name: string;
  crateName: string;
  version: string;
  baseUrl: string;
  doc?: string;
  enums: EnumSpec[];
  models: ModelSpec[];
  errors: ErrorVariantSpec[];
  operations: OperationSpec[];
}

export const petstoreSpec: ServiceSpec = {
  name: "Petstore",
  crateName: "petstore_client",
  version: "0.1.0",
  baseUrl: "https://api.petstore.example.com/v1",
  doc: "Generated Rust client crate for the Petstore service.",
  enums: [
    {
      name: "PetStatus",
      doc: "Lifecycle status of a pet in the store.",
      variants: [
        {
          name: "Available",
          wireValue: "available",
          doc: "Pet is available for adoption.",
        },
        {
          name: "Pending",
          wireValue: "pending",
          doc: "Adoption request is in progress.",
        },
        {
          name: "Sold",
          wireValue: "sold",
          doc: "Pet has been adopted.",
        },
      ],
    },
  ],
  models: [
    {
      name: "Toy",
      doc: "A toy associated with a pet.",
      fields: [
        {
          name: "name",
          type: "string",
          doc: "Display name of the toy.",
        },
        {
          name: "color",
          type: "string",
          optional: true,
          doc: "Optional color label.",
        },
      ],
    },
    {
      name: "Pet",
      doc: "A pet record managed by the Petstore API.",
      fields: [
        {
          name: "id",
          type: "u64",
          doc: "Unique pet identifier.",
        },
        {
          name: "name",
          type: "string",
          doc: "Pet name.",
        },
        {
          name: "status",
          type: { enum: "PetStatus" },
          doc: "Current store status.",
        },
        {
          name: "favorite_toy",
          type: { model: "Toy" },
          optional: true,
          doc: "Optional favorite toy.",
        },
        {
          name: "tags",
          type: { list: "string" },
          doc: "Searchable labels attached to the pet.",
        },
        {
          name: "attributes",
          type: { map: "string" },
          doc: "Arbitrary key-value metadata.",
        },
      ],
    },
    {
      name: "CreatePetRequest",
      doc: "Payload for registering a new pet.",
      fields: [
        {
          name: "name",
          type: "string",
          doc: "Name for the new pet.",
        },
        {
          name: "status",
          type: { enum: "PetStatus" },
          doc: "Initial availability status.",
        },
        {
          name: "tags",
          type: { list: "string" },
          doc: "Initial tags.",
        },
      ],
    },
  ],
  errors: [
    {
      name: "NotFound",
      kind: "struct",
      role: "not_found",
      message: "resource not found",
      doc: "The requested resource could not be found.",
      fields: [
        { name: "resource", type: "string" },
        { name: "id", type: "string" },
      ],
    },
    {
      name: "InvalidInput",
      kind: "tuple",
      role: "invalid_input",
      message: "invalid input",
      doc: "A request parameter failed local validation.",
      payload: "string",
    },
    {
      name: "Transport",
      kind: "tuple",
      role: "transport",
      message: "transport error",
      doc: "An underlying transport failure occurred.",
      payload: "string",
    },
    {
      name: "Unauthorized",
      kind: "unit",
      message: "unauthorized request",
      doc: "Authentication credentials were missing or rejected.",
    },
  ],
  operations: [
    {
      name: "list_pets",
      doc: "List pets matching optional filter criteria.",
      method: "GET",
      path: "/pets",
      queryParams: [
        { name: "status", type: "string", optional: true },
        { name: "limit", type: "u64", optional: true },
      ],
      responseBody: { list: { model: "Pet" } },
    },
    {
      name: "get_pet",
      doc: "Fetch a single pet by its identifier.",
      method: "GET",
      path: "/pets/{pet_id}",
      pathParams: [{ name: "pet_id", type: "string" }],
      responseBody: { model: "Pet" },
    },
    {
      name: "create_pet",
      doc: "Create a new pet in the store.",
      method: "POST",
      path: "/pets",
      requestBody: { model: "CreatePetRequest" },
      responseBody: { model: "Pet" },
    },
    {
      name: "delete_pet",
      doc: "Remove a pet from the store.",
      method: "DELETE",
      path: "/pets/{pet_id}",
      pathParams: [{ name: "pet_id", type: "string" }],
    },
  ],
};
