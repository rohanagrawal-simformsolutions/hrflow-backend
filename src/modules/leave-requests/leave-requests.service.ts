import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Employee } from '@shared/interfaces/employee.interface';
import { LeaveRequest } from '@shared/interfaces/leave-request.interface';
import { User, UserRole } from '@shared/interfaces/user.interface';
import { InMemoryStore } from '@shared/../store/in-memory.store';
import { LeaveBalanceService } from '../leave-balance/leave-balance.service';
import { LeaveTypesService } from '../leave-types/leave-types.service';
import { EmployeesService } from '../employees/employees.service';
import { CreateLeaveRequestDto } from './dto/create-leave-request.dto';
import { ApproveLeaveRequestDto } from './dto/approve-leave-request.dto';
import { RejectLeaveRequestDto } from './dto/reject-leave-request.dto';
import { CancelLeaveRequestDto } from './dto/cancel-leave-request.dto';
import { QueryLeaveRequestsDto } from './dto/query-leave-requests.dto';

@Injectable()
export class LeaveRequestsService {
  constructor(
    private readonly store: InMemoryStore,
    private readonly leaveBalanceService: LeaveBalanceService,
    private readonly leaveTypesService: LeaveTypesService,
    private readonly employeesService: EmployeesService,
  ) {}

  /**
   * ============================================================
   * HELPER: ACTOR RESOLUTION & AUTHORIZATION
   * ============================================================
   */

  private getActorEmployeeOrThrow(userId: string): Employee {
    const employee = this.employeesService.getByUserId(userId);
    if (!employee) {
      throw new NotFoundException('Employee record not found for user');
    }
    return employee;
  }

  private assertCanSubmitForEmployee(
    actor: Employee,
    targetEmployeeId: string,
  ): void {
    if (actor.id === targetEmployeeId) return; // self submission always ok
    if (actor.id !== targetEmployeeId) {
      // only hr_admin can submit on behalf
      throw new ForbiddenException(
        'Only HR admin can submit on behalf of employees',
      );
    }
  }

  private assertManagerScope(
    managerEmployeeId: string,
    reportEmployeeId: string,
  ): void {
    const report = this.employeesService.findOne(reportEmployeeId);
    if (report.managerId !== managerEmployeeId) {
      throw new ForbiddenException('Manager can only approve direct reports');
    }
  }

  private assertCanActionRequest(
    actor: Employee,
    actorUser: User,
    request: LeaveRequest,
  ): void {
    const requestEmployee = this.employeesService.findOne(request.employeeId);

    if (actorUser.role === 'hr_admin') return; // hr_admin can action any

    if (actorUser.role === 'manager') {
      // manager can only action direct reports, not self
      if (actor.id === request.employeeId) {
        throw new ForbiddenException(
          'Manager cannot approve/reject own request',
        );
      }
      this.assertManagerScope(actor.id, request.employeeId);
      return;
    }

    throw new ForbiddenException(
      'Only manager or HR admin can approve/reject requests',
    );
  }

  /**
   * ============================================================
   * HELPER: DATE & WORKING DAY CALCULATIONS
   * ============================================================
   */

  private isWeekend(date: Date): boolean {
    const day = date.getUTCDay();
    return day === 0 || day === 6; // 0 = Sunday, 6 = Saturday
  }

  private isPublicHoliday(isoDate: string): boolean {
    return this.store.publicHolidays.some((h) => h.date === isoDate);
  }

  private getYearFromDate(dateString: string): number {
    return parseInt(dateString.split('-')[0], 10);
  }

  private calculateWorkingDays(fromDate: string, toDate: string): number {
    const start = new Date(`${fromDate}T00:00:00.000Z`);
    const end = new Date(`${toDate}T00:00:00.000Z`);
    let count = 0;

    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const isoDate = d.toISOString().split('T')[0];
      if (!this.isWeekend(d) && !this.isPublicHoliday(isoDate)) {
        count++;
      }
    }

    return count;
  }

  /**
   * ============================================================
   * HELPER: BUSINESS RULE ASSERTIONS
   * ============================================================
   */

  private assertNoApprovedOverlap(
    employeeId: string,
    fromDate: string,
    toDate: string,
  ): void {
    const overlaps = this.store.leaveRequests.some((req) => {
      if (req.employeeId !== employeeId || req.status !== 'approved') {
        return false;
      }
      return req.fromDate <= toDate && req.toDate >= fromDate;
    });

    if (overlaps) {
      throw new ConflictException(
        'Request overlaps with existing approved leave',
      );
    }
  }

  private assertSufficientBalance(
    employeeId: string,
    leaveTypeId: string,
    year: number,
    days: number,
  ): void {
    const balance = this.leaveBalanceService.getBalance(
      employeeId,
      leaveTypeId,
      year,
    );

    if (!balance) {
      throw new NotFoundException(
        'Leave balance not found for employee and leave type',
      );
    }

    if (balance.remaining < days) {
      throw new BadRequestException(
        `Insufficient balance. Requested: ${days} days, Available: ${balance.remaining} days`,
      );
    }
  }

  /**
   * ============================================================
   * MAIN OPERATIONS
   * ============================================================
   */

  async create(user: User, dto: CreateLeaveRequestDto): Promise<LeaveRequest> {
    const actor = this.getActorEmployeeOrThrow(user.id);

    // Validate leave type exists and is active
    const leaveType = this.leaveTypesService.findOne(dto.leaveTypeId);
    if (!leaveType.isActive) {
      throw new BadRequestException('Leave type is not active');
    }

    // Validate date range
    if (dto.fromDate > dto.toDate) {
      throw new BadRequestException('fromDate must be <= toDate');
    }

    // Calculate working days
    const workingDays = this.calculateWorkingDays(dto.fromDate, dto.toDate);
    if (workingDays <= 0) {
      throw new BadRequestException(
        'Leave period must include at least 1 working day',
      );
    }

    // Check for overlaps with approved requests
    this.assertNoApprovedOverlap(actor.id, dto.fromDate, dto.toDate);

    // Check balance sufficiency
    const year = this.getYearFromDate(dto.fromDate);
    this.assertSufficientBalance(actor.id, dto.leaveTypeId, year, workingDays);

    // Create pending request (no deduction yet)
    const request: LeaveRequest = {
      id: this.store.generateId(),
      employeeId: actor.id,
      leaveTypeId: dto.leaveTypeId,
      fromDate: dto.fromDate,
      toDate: dto.toDate,
      workingDays,
      reason: dto.reason,
      status: 'pending',
      createdAt: this.store.now(),
      updatedAt: this.store.now(),
    };

    this.store.leaveRequests.push(request);
    return request;
  }

  async getMyRequests(user: User): Promise<LeaveRequest[]> {
    const actor = this.getActorEmployeeOrThrow(user.id);
    return this.store.leaveRequests
      .filter((req) => req.employeeId === actor.id)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async getTeamRequests(user: User): Promise<LeaveRequest[]> {
    const actor = this.getActorEmployeeOrThrow(user.id);

    if (user.role === 'hr_admin') {
      return this.store.leaveRequests.sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      );
    }

    if (user.role === 'manager') {
      return this.store.leaveRequests
        .filter((req) => {
          const emp = this.employeesService.findOne(req.employeeId);
          return emp.managerId === actor.id;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    throw new ForbiddenException(
      'Only manager or HR admin can view team requests',
    );
  }

  async findAll(query: QueryLeaveRequestsDto): Promise<LeaveRequest[]> {
    let results = [...this.store.leaveRequests];

    if (query.employeeId) {
      results = results.filter((req) => req.employeeId === query.employeeId);
    }

    if (query.departmentId) {
      results = results.filter((req) => {
        const emp = this.employeesService.findOne(req.employeeId);
        return emp.departmentId === query.departmentId;
      });
    }

    if (query.status) {
      results = results.filter((req) => req.status === query.status);
    }

    if (query.fromDate && query.toDate) {
      const filterStart = query.fromDate;
      const filterEnd = query.toDate;
      results = results.filter((req) => {
        return req.fromDate <= filterEnd && req.toDate >= filterStart;
      });
    }

    return results.sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async approve(
    id: string,
    user: User,
    dto: ApproveLeaveRequestDto,
  ): Promise<LeaveRequest> {
    const actor = this.getActorEmployeeOrThrow(user.id);
    const request = this.store.leaveRequests.find((r) => r.id === id);

    if (!request) {
      throw new NotFoundException('Leave request not found');
    }

    if (request.status !== 'pending') {
      throw new BadRequestException('Only pending requests can be approved');
    }

    // Check authorization
    this.assertCanActionRequest(actor, user, request);

    // Update status
    request.status = 'approved';
    request.updatedAt = this.store.now();

    // Create audit record
    const year = this.getYearFromDate(request.fromDate);
    this.store.leaveApprovals.push({
      id: this.store.generateId(),
      leaveRequestId: id,
      approverEmployeeId: actor.id,
      action: 'approved',
      comments: dto.comments ?? '',
      actionDate: this.store.now(),
    });

    // Deduct balance
    this.leaveBalanceService.deduct(
      request.employeeId,
      request.leaveTypeId,
      request.workingDays,
      year,
    );

    return request;
  }

  async reject(
    id: string,
    user: User,
    dto: RejectLeaveRequestDto,
  ): Promise<LeaveRequest> {
    const actor = this.getActorEmployeeOrThrow(user.id);
    const request = this.store.leaveRequests.find((r) => r.id === id);

    if (!request) {
      throw new NotFoundException('Leave request not found');
    }

    if (request.status !== 'pending') {
      throw new BadRequestException('Only pending requests can be rejected');
    }

    // Check authorization
    this.assertCanActionRequest(actor, user, request);

    // Update status
    request.status = 'rejected';
    request.updatedAt = this.store.now();

    // Create audit record (no balance deduction for rejection)
    this.store.leaveApprovals.push({
      id: this.store.generateId(),
      leaveRequestId: id,
      approverEmployeeId: actor.id,
      action: 'rejected',
      comments: dto.reason,
      actionDate: this.store.now(),
    });

    return request;
  }

  async cancel(
    id: string,
    user: User,
    dto: CancelLeaveRequestDto,
  ): Promise<LeaveRequest> {
    const actor = this.getActorEmployeeOrThrow(user.id);
    const request = this.store.leaveRequests.find((r) => r.id === id);

    if (!request) {
      throw new NotFoundException('Leave request not found');
    }

    if (request.status !== 'pending' && request.status !== 'approved') {
      throw new BadRequestException(
        'Only pending or approved requests can be cancelled',
      );
    }

    // Check authorization: employee own request or hr_admin
    if (user.role !== 'hr_admin' && actor.id !== request.employeeId) {
      throw new ForbiddenException(
        'Employee can only cancel own request; HR admin can cancel any',
      );
    }

    const wasApproved = request.status === 'approved';

    // Update status
    request.status = 'cancelled';
    request.updatedAt = this.store.now();

    // Restore balance if it was approved
    if (wasApproved) {
      const year = this.getYearFromDate(request.fromDate);
      this.leaveBalanceService.restore(
        request.employeeId,
        request.leaveTypeId,
        request.workingDays,
        year,
      );
    }

    return request;
  }
}
