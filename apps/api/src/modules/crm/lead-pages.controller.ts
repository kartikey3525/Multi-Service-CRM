import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { LeadModel } from './models';
import { LeadPageModel } from './lead-pages.models';
import type { Request } from 'express';
const hits = new Map<string, number[]>();
@Controller()
export class LeadPagesController {
  @Get('v1/public/lead-pages/:slug') async page(@Param('slug') slug: string) {
    const page = await LeadPageModel.findOne({ slug, published: true }).lean();
    if (!page) throw new BadRequestException('Lead page not found.');
    return { slug: page.slug, title: page.title };
  }
  @Post('v1/public/lead-pages/:slug/leads') async submit(
    @Param('slug') slug: string,
    @Body() body: any,
    @Req() req: Request,
  ) {
    const page = await LeadPageModel.findOne({ slug, published: true }).lean();
    if (!page) throw new BadRequestException('Lead page not found.');
    if (body.honeypot) return { accepted: true };
    if (body.consent !== true)
      throw new BadRequestException('Record customer consent before saving.');
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((time) => now - time < 60_000);
    if (recent.length >= 5) throw new BadRequestException('Too many enquiries.');
    hits.set(key, [...recent, now]);
    if (
      typeof body.name !== 'string' ||
      body.name.trim().length < 2 ||
      typeof body.mobile !== 'string' ||
      body.mobile.trim().length < 7
    )
      throw new BadRequestException('Lead details are invalid.');
    const [lead] = await LeadModel.create([
      {
        partnerId: page.partnerId,
        name: body.name.trim(),
        businessName: String(body.businessName ?? '').trim(),
        mobile: body.mobile.trim(),
        email: body.email,
        source: `lead_page:${page.slug}`,
        consentAt: new Date(),
      },
    ]);
    return { leadId: String(lead!._id) };
  }
}
