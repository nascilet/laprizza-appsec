# ADR-0003: MongoDB and Mongoose for Persistence

**Status:** Accepted  
**Decision Scope:** Data Persistence  

## 1. Context and Problem

LaPrizza must persist information associated with restaurant operations, including users, customers, product categories, pizza component types, allergens, pizza sizes, and products.

As the system evolves, additional operations such as orders, stock management, and kitchen planning will also require access to persistent information.

The data model contains both structured relationships and attributes that may evolve as new requirements are implemented.

The team must choose a persistence technology that supports the application's data requirements, integrates with the Node.js backend, and remains isolated from the Domain and Application layers.

## 2. Decision Drivers

- Persist and retrieve restaurant information reliably.
- Support the evolution of application data structures.
- Integrate with Node.js and Express.
- Provide suitable querying and data-validation mechanisms.
- Support relationships and consistency requirements.
- Allow persistence to be isolated behind repository contracts.
- Support automated integration testing.

## 3. Considered Alternatives

### Alternative A — PostgreSQL with a Relational Data Model

**Advantages:**
- Strong relational integrity mechanisms.
- Mature transaction support.
- Well suited to structured relationships and complex joins.
- Explicit database constraints.

**Disadvantages:**
- Changes to the relational schema require migrations.
- Some nested or evolving data structures may require additional mapping.
- Object-to-relational mapping introduces its own complexity.

### Alternative B — MongoDB with the Native Node.js Driver

**Advantages:**
- Direct integration with MongoDB.
- Full access to database operations.
- No additional object-document modeling library.
- Flexible document-oriented persistence.

**Disadvantages:**
- More manual work to define consistent document structures.
- Application-level mapping and validation require additional implementation.
- Repeated persistence logic may become harder to maintain.

### Alternative C — MongoDB with Mongoose

**Advantages:**
- Document-oriented persistence.
- Schema definitions and validation mechanisms.
- Convenient Node.js integration.
- Modeling and querying facilities.
- Support for consistent persistence conventions.

**Disadvantages:**
- Introduces an additional library and abstraction.
- Relationships and consistency requirements still need explicit design.
- Schema flexibility may allow poorly controlled data evolution.
- Mongoose models can create unwanted coupling if exposed outside Infrastructure.

## 4. Decision

The team adopts **MongoDB as the primary database and Mongoose as the persistence modeling library**.

MongoDB stores the application's persistent information.

Mongoose is used in the Infrastructure layer to define persistence schemas and implement database operations.

The Application layer accesses persistence through repository contracts, while Infrastructure provides their concrete implementations.

Domain entities and value objects remain independent of Mongoose schemas and documents.

The Backend API remains responsible for authoritative persistent data, including information used by the AI Planning Service.

## 5. Rationale

The selection of MongoDB and Mongoose was strongly influenced by the technological stack adopted in the ARQSI course.

The course materials explicitly state that MongoDB is used throughout ARQSI and present Mongoose as the object-document modeling library for Node.js. The materials also provide examples of database connection, schema definition, and persistence operations.

Adopting this stack allows the team to apply the technologies and practices covered during the course, reducing the learning and integration effort required within the project's academic constraints.

From a technical perspective, MongoDB provides document-oriented persistence and flexibility in representing evolving data structures. Mongoose complements it with schema definitions, validation mechanisms, and a consistent modeling interface.

However, these advantages do not establish that MongoDB is objectively superior to a relational database for LaPrizza.

The system contains several interconnected business concepts, including products, pizza components, allergens, orders, and stock information. A relational database such as PostgreSQL would be a valid alternative and could offer important advantages in enforcing relationships, referential integrity, and transactional consistency.

Consequently, the decision is **not based on a demonstrated technical superiority of MongoDB over PostgreSQL**.

Instead, the team prioritizes alignment with the ARQSI reference technology stack, familiarity with the course's development practices, and compatibility with the selected Node.js backend.

The team accepts the resulting trade-offs, particularly the need to manage document relationships, data consistency, and appropriate transactional behavior.

To limit the architectural impact of this choice, MongoDB and Mongoose are isolated within the Infrastructure layer, while Application services access persistence through repository contracts. This reduces direct coupling between business logic and the selected database technology.

## 6. Consequences

### Positive

- Flexible document-oriented persistence.
- Integration with the Node.js ecosystem.
- Consistent persistence schemas through Mongoose.
- Reduced repetition in data-access implementation.
- Repository abstractions protect Application and Domain from database-specific details.
- Support for automated persistence integration tests.

### Negative and Risks

- Relationships between documents require deliberate modeling.
- Some operations may require multi-document transactions.
- Schema flexibility can introduce inconsistent data if poorly controlled.
- Mongoose introduces additional dependency and mapping complexity.
- Changes to existing document structures may require data migrations.
- Query performance depends on appropriate indexes and data modeling.

## 7. Architectural Impact

This decision is represented in:

- **C4 Container Diagram:** MongoDB as the persistent database container.
- **Backend Component Diagram:** Repository Interfaces and MongoDB Repository Adapters.
- **High-Level Module Uses:** Infrastructure implements Application-owned repository contracts.
- **High-Level Module Decomposition:** Persistence implementations belong to Infrastructure.

The Domain layer does not depend on MongoDB or Mongoose.

The independent AI Planning Service does not directly own or modify the authoritative MongoDB data.

## 8. Validation

The implementation should demonstrate that:

- Mongoose dependencies remain within Infrastructure.
- Application services access persistence through repository contracts.
- Domain entities are independent of Mongoose documents.
- Repository implementations correctly map and persist application data.
- Integration tests cover relevant database operations.
- Required uniqueness constraints and indexes are defined.
- Operations requiring stronger consistency use appropriate mechanisms.
- Database failures are handled without exposing persistence-specific details to clients.