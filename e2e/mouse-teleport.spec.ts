import { test, expect } from '@playwright/test';

test.use({ baseURL: 'http://localhost:4173' });

test.describe('AI/Bot Mouse Teleport Detection', () => {
  test('1. การลากเมาส์แบบคนปกติ (Human-like movement) ต้องไม่แจ้งเตือน', async ({ page }) => {
    await page.goto('/');
    await page.locator('select').first().selectOption('นาย');
    await page.getByPlaceholder('กรอกชื่อ - นามสกุล').fill('ทดสอบ คนจริง');
    await page.getByPlaceholder('กรอกรหัสนักศึกษา / รหัสประจำตัว').fill('69319019991');
    await page.getByRole('button', { name: 'เริ่มทำแบบทดสอบ' }).click();

    // รอหน้าข้อสอบ
    const firstOption = page.locator('.notion-choice-item').first();
    await expect(firstOption).toBeVisible();

    // ลากเมาส์แบบคนปกติ (steps: 15) ไปคลิกตัวเลือกแรก
    const box1 = await firstOption.boundingBox();
    expect(box1).not.toBeNull();
    await page.mouse.move(box1!.x + box1!.width / 2, box1!.y + box1!.height / 2, { steps: 15 });
    await page.mouse.click(box1!.x + box1!.width / 2, box1!.y + box1!.height / 2);

    // ลากเมาส์แบบคนปกติ (steps: 15) ไปคลิกปุ่ม ข้อถัดไป
    const nextBtn = page.getByRole('button', { name: 'ข้อถัดไป' });
    const box2 = await nextBtn.boundingBox();
    expect(box2).not.toBeNull();
    await page.mouse.move(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2, { steps: 15 });
    await page.mouse.click(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2);

    // ลากเมาส์แบบคนปกติไปคลิกตัวเลือกข้อ 2
    const secondQOption = page.locator('.notion-choice-item').nth(1);
    const box3 = await secondQOption.boundingBox();
    expect(box3).not.toBeNull();
    await page.mouse.move(box3!.x + box3!.width / 2, box3!.y + box3!.height / 2, { steps: 15 });
    await page.mouse.click(box3!.x + box3!.width / 2, box3!.y + box3!.height / 2);

    // ต้องไม่ขึ้นแจ้งเตือน AI/Bot
    await expect(page.getByText('ตรวจพบการควบคุมเมาส์ผิดปกติ (AI/Bot)')).not.toBeVisible();
  });

  test('2. การวาร์ปเมาส์คลิกข้ามจุดโดยไม่ลากเมาส์ (Bot/AI Teleport) ต้องตรวจจับและแจ้งเตือน', async ({ page }) => {
    await page.goto('/');
    await page.locator('select').first().selectOption('นาย');
    await page.getByPlaceholder('กรอกชื่อ - นามสกุล').fill('ทดสอบ บอทวาร์ป');
    await page.getByPlaceholder('กรอกรหัสนักศึกษา / รหัสประจำตัว').fill('69319019992');
    await page.getByRole('button', { name: 'เริ่มทำแบบทดสอบ' }).click();

    const firstOption = page.locator('.notion-choice-item').first();
    await expect(firstOption).toBeVisible();

    // คลิกจุดที่ 1 (ตัวเลือกแรก)
    const box1 = await firstOption.boundingBox();
    await page.mouse.click(box1!.x + box1!.width / 2, box1!.y + box1!.height / 2);

    // วาร์ปไปคลิกจุดที่ 2 (ปุ่ม ข้อถัดไป) โดยไม่ลากเมาส์
    const nextBtn = page.getByRole('button', { name: 'ข้อถัดไป' });
    const box2 = await nextBtn.boundingBox();
    await page.mouse.click(box2!.x + box2!.width / 2, box2!.y + box2!.height / 2);

    // วาร์ปไปคลิกจุดที่ 3 (ตัวเลือกข้อ 2) โดยไม่ลากเมาส์ -> ครบ 2 ครั้ง ต้องแจ้งเตือนทันที
    const secondQOption = page.locator('.notion-choice-item').nth(1);
    const box3 = await secondQOption.boundingBox();
    await page.mouse.click(box3!.x + box3!.width / 2, box3!.y + box3!.height / 2);

    await expect(page.getByText('ตรวจพบการควบคุมเมาส์ผิดปกติ (AI/Bot)')).toBeVisible();
  });
});
