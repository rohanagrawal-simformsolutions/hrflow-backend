# Copilot Instruction Guide for HRFlow Backend

## Project context

This project is a NestJS + TypeScript backend for HRFlow using an in-memory data store.
Current priority is implementing leave request workflows across roles:

- employee
- manager
- hr_admin

Treat this document as the default implementation contract when generating or modifying backend code.

## Tech and architecture baseline

- Framework: NestJS 11
- Language: TypeScript (strict mode enabled)
- Validation: class-validator + class-transformer via global ValidationPipe
- Auth: JWT + Passport strategies
- Authorization: role-based with `@Roles(...)` and `RolesGuard`
- API docs: Swagger decorators (`@ApiTags`, `@ApiOperation`, `@ApiBearerAuth`, etc.)
- Storage: `InMemoryStore` arrays under `src/store/in-memory.store.ts`
- Path aliases: `@shared/*`, `@modules/*`
- Global prefix: `/api/v1`

## Code conventions to follow

- Keep module structure consistent:
  - `<feature>.controller.ts`
  - `<feature>.service.ts`
  - `<feature>.module.ts`
  - `dto/` for request DTOs
- Prefer explicit return types on service methods.
- Throw Nest exceptions (`BadRequestException`, `ForbiddenException`, `NotFoundException`, `ConflictException`) for business violations.
- Use ISO date strings (`YYYY-MM-DD`) for leave dates, matching existing interfaces.
- Use existing store helpers for generated values:
  - `this.store.generateId()`
  - `this.store.now()`
- Avoid introducing external persistence or ORM changes unless specifically requested.
- Keep code focused; do not refactor unrelated modules.

## Security and access control rules

Always enforce access both at controller and service level.

Controller-level requirements:

- Use `@UseGuards(JwtAuthGuard, RolesGuard)` for protected routes.
- Add `@Roles(...)` where role restrictions are explicit.

Service-level requirements:

- Never rely only on controller decorators for authorization-sensitive actions.
- Validate actor scope before mutating leave requests.

Role matrix:

- employee:
  - submit own leave request
  - view own leave requests
  - cancel own requests (pending and approved for now)
  - cannot approve/reject any request
- manager:
  - view only direct report leave requests
  - approve/reject only direct report requests
  - cannot approve own request
  - if manager submits own leave, approval authority is hr_admin only
- hr_admin:
  - view all requests
  - filter by employee, department, date range, status
  - submit on behalf of employees
  - approve/reject any request
  - cancel any request

## Leave request domain rules (must implement)

When implementing `leave-requests` features, enforce all rules below.

Submission:

- Inputs: `leaveTypeId`, `fromDate`, `toDate`, `reason` (and optional `employeeId` for HR on-behalf submissions).
- Validate:
  - employee exists and is active
  - leave type exists and active
  - `fromDate <= toDate`
- Compute `workingDays` by excluding:
  - weekends (Saturday, Sunday)
  - public holidays from `store.publicHolidays`
- Reject if computed `workingDays <= 0`.
- Check balance sufficiency before creating request.
- Detect overlap with existing approved requests for same employee.
- Create request with `status = 'pending'`.
- Do not deduct balance at submission time.

Approval:

- Approver must be authorized by role and scope.
- Manager may only approve direct reports.
- Manager cannot approve own request.
- Manager requests require hr_admin approval.
- On approve:
  - request must currently be `pending`
  - set status to `approved`
  - create `LeaveApproval` record (`action = 'approved'`)
  - deduct leave balance for request year

Rejection:

- Request must currently be `pending`.
- Rejection comment is mandatory and non-empty.
- Set status to `rejected`.
- Create `LeaveApproval` record (`action = 'rejected'`).
- Do not deduct balance.

Cancellation:

- Allowed statuses for cancellation in this phase: `pending`, `approved`.
- Employee can cancel own eligible request.
- hr_admin can cancel any eligible request.
- If cancelling an `approved` request, restore deducted balance.
- Record timestamps and status transitions consistently.

## Query and filter requirements for HR admin

Provide an endpoint for HR admin to query requests with optional filters:

- `employeeId`
- `departmentId`
- `status`
- `fromDate`
- `toDate`

Filtering expectations:

- Date range filtering should consider overlap with request period (`fromDate` to `toDate`).
- Department filter should be resolved through employee records.

## Suggested helper methods for LeaveRequestsService

Prefer extracting business rules into small internal helpers:

- `getActorEmployeeOrThrow(userId: string)`
- `assertCanSubmitForEmployee(actor, targetEmployeeId)`
- `assertCanActionRequest(actor, request)`
- `assertManagerScope(managerEmployeeId, targetEmployeeId)`
- `calculateWorkingDays(fromDate: string, toDate: string): number`
- `isWeekend(date: Date): boolean`
- `isPublicHoliday(isoDate: string): boolean`
- `assertNoApprovedOverlap(employeeId: string, fromDate: string, toDate: string)`
- `assertSufficientBalance(employeeId: string, leaveTypeId: string, year: number, days: number)`

## DTO expectations for leave-requests module

Create and use DTOs with validation decorators.

Typical DTOs:

- `CreateLeaveRequestDto`
- `ReviewLeaveRequestDto` (for reject reason / optional approve comments)
- `CancelLeaveRequestDto` (optional comment)
- `QueryLeaveRequestsDto` (for HR filters)

Validation guidance:

- Use `@IsUUID()` for IDs where applicable.
- Use `@IsDateString()` for dates.
- Use `@IsEnum(...)` for status filters.
- Use `@IsOptional()` for optional filters.
- Use `@IsString()` + `@MinLength(1)` for mandatory comments/reasons.

## API behavior and response consistency

- Keep endpoint naming consistent with current controller scaffold:
  - `POST /leave-requests`
  - `GET /leave-requests/my`
  - `GET /leave-requests/team`
  - `GET /leave-requests`
  - `PUT /leave-requests/:id/approve`
  - `PUT /leave-requests/:id/reject`
  - `PUT /leave-requests/:id/cancel`
- Annotate routes with Swagger metadata.
- Return plain objects/entities consistent with existing modules (no custom global wrappers unless app-level interceptor is enabled).

## Testing checklist for this feature

When generating tests, cover at minimum:

- working days excluding weekends
- working days excluding public holidays
- zero-day invalid leave window
- overlap rejection against approved requests
- insufficient balance rejection
- manager scope enforcement (own team only)
- manager self-approval rejection
- manager request requiring hr_admin approval
- rejection requiring non-empty reason
- balance deduction only on approval
- balance restoration on approved request cancellation
- employee vs manager vs hr_admin visibility scope

## Out-of-scope unless explicitly requested

- Database migration from in-memory store
- Notification delivery integrations (email/SMS/push)
- Multi-level approval chains beyond manager/hr_admin
- Payroll integration
- Changes to unrelated auth bugs or seeded training defects

## Execution priorities for Copilot

1. Correct authorization and scope checks
2. Correct leave-day calculation and balance handling
3. Correct state transitions and audit records (`leaveApprovals`)
4. Input validation and clear exception messages
5. Swagger and code readability
