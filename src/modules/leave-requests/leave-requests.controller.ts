import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@shared/decorators/current-user.decorator';
import { Roles } from '@shared/decorators/roles.decorator';
import { JwtAuthGuard } from '@shared/guards/jwt-auth.guard';
import { RolesGuard } from '@shared/guards/roles.guard';
import { User } from '@shared/interfaces/user.interface';
import { ApproveLeaveRequestDto } from './dto/approve-leave-request.dto';
import { CancelLeaveRequestDto } from './dto/cancel-leave-request.dto';
import { CreateLeaveRequestDto } from './dto/create-leave-request.dto';
import { QueryLeaveRequestsDto } from './dto/query-leave-requests.dto';
import { RejectLeaveRequestDto } from './dto/reject-leave-request.dto';
import { LeaveRequestsService } from './leave-requests.service';

@ApiTags('Leave Requests')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('leave-requests')
export class LeaveRequestsController {
  constructor(private readonly leaveRequestsService: LeaveRequestsService) {}

  @Post()
  @ApiOperation({ summary: 'Submit a new leave request' })
  async create(@CurrentUser() user: User, @Body() dto: CreateLeaveRequestDto) {
    return this.leaveRequestsService.create(user, dto);
  }

  @Get('my')
  @ApiOperation({ summary: 'Get own leave requests' })
  async getMyRequests(@CurrentUser() user: User) {
    return this.leaveRequestsService.getMyRequests(user);
  }

  @Get('team')
  @Roles('manager', 'hr_admin')
  @ApiOperation({ summary: 'Get team leave requests (manager, hr_admin only)' })
  async getTeamRequests(@CurrentUser() user: User) {
    return this.leaveRequestsService.getTeamRequests(user);
  }

  @Get()
  @Roles('hr_admin')
  @ApiOperation({
    summary: 'Get all leave requests with optional filters (HR Admin only)',
  })
  @ApiQuery({ name: 'employeeId', required: false, type: String })
  @ApiQuery({ name: 'departmentId', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'fromDate', required: false, type: String })
  @ApiQuery({ name: 'toDate', required: false, type: String })
  async findAll(@Query() query: QueryLeaveRequestsDto) {
    return this.leaveRequestsService.findAll(query);
  }

  @Put(':id/approve')
  @Roles('manager', 'hr_admin')
  @ApiOperation({ summary: 'Approve a leave request (manager, hr_admin only)' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Body() dto: ApproveLeaveRequestDto,
  ) {
    return this.leaveRequestsService.approve(id, user, dto);
  }

  @Put(':id/reject')
  @Roles('manager', 'hr_admin')
  @ApiOperation({
    summary: 'Reject a leave request with reason (manager, hr_admin only)',
  })
  async reject(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Body() dto: RejectLeaveRequestDto,
  ) {
    return this.leaveRequestsService.reject(id, user, dto);
  }

  @Put(':id/cancel')
  @ApiOperation({
    summary: 'Cancel a leave request (employee own / hr_admin any)',
  })
  async cancel(
    @Param('id') id: string,
    @CurrentUser() user: User,
    @Body() dto: CancelLeaveRequestDto,
  ) {
    return this.leaveRequestsService.cancel(id, user, dto);
  }
}
