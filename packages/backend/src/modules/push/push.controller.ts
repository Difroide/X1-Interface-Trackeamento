import { Body, Controller, Get, Headers, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../shared/services/supabase.service';
import { PushService } from './push.service';
import { SubscribePushDto, UnsubscribePushDto } from './dto/push-subscription.dto';

@Controller('push')
@UseGuards(AuthGuard)
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Get('config')
  getConfig(@CurrentUser() user: AuthUser) {
    return this.pushService.getConfig(user.id);
  }

  @Post('subscribe')
  subscribe(
    @CurrentUser() user: AuthUser,
    @Body() dto: SubscribePushDto,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.pushService.subscribe(user.id, dto, userAgent);
  }

  @Post('unsubscribe')
  unsubscribe(@CurrentUser() user: AuthUser, @Body() dto: UnsubscribePushDto) {
    return this.pushService.unsubscribe(user.id, dto.endpoint);
  }

  @Post('test')
  sendTest(@CurrentUser() user: AuthUser) {
    return this.pushService.sendTest(user.id);
  }
}