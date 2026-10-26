// ─────────────────────────────────────────────────────────────────────────────
// mock.js — حالت نمایشی/تمرینی (RUBINO_MOCK=1)
// بدون اتصال واقعی به روبینو، همهٔ صفحات پنل کار می‌کنند تا ظاهر و روند را ببینید.
// ─────────────────────────────────────────────────────────────────────────────
import { randomString } from './rubika.js';

const now = Date.now();

const profile = {
  id: 'mock-profile-0001',
  name: 'دبستان پسرانه دکتر حافظی',
  username: 'drhafezi_school',
  bio: 'دبستان پسرانه دکتر حافظی — آموزش و پرورش نسل آینده',
  email: 'info@drhafezi-school.ir',
  follower_count: 1840,
  following_count: 96,
  post_count: 3,
  is_default: true,
};

const posts = [
  {
    post_id: 'mock-post-1003',
    profile_id: profile.id,
    caption: 'جشن آغاز سال تحصیلی جدید در دبستان دکتر حافظی 🎒✨',
    post_type: 'Picture',
    created_time: now - 1000 * 60 * 60 * 5,
    like_count: 214,
    comment_count: 12,
    view_count: 1520,
    share_link: 'https://rubika.ir/post/mock1003',
  },
  {
    post_id: 'mock-post-1002',
    profile_id: profile.id,
    caption: 'اردوی علمی پایهٔ پنجم — بازدید از موزهٔ علوم 🧪',
    post_type: 'Picture',
    created_time: now - 1000 * 60 * 60 * 30,
    like_count: 168,
    comment_count: 7,
    view_count: 980,
    share_link: 'https://rubika.ir/post/mock1002',
  },
  {
    post_id: 'mock-post-1001',
    profile_id: profile.id,
    caption: 'اطلاعیهٔ جلسهٔ اولیا و مربیان — پنجشنبه ساعت ۱۰ صبح',
    post_type: 'Picture',
    created_time: now - 1000 * 60 * 60 * 54,
    like_count: 92,
    comment_count: 21,
    view_count: 640,
    share_link: 'https://rubika.ir/post/mock1001',
  },
];

const stories = [
  {
    story_id: 'mock-story-2001',
    profile_id: profile.id,
    story_type: 'Picture',
    created_time: now - 1000 * 60 * 60 * 2,
    view_count: 312,
    duration: 15,
  },
];

const comments = [
  { comment_id: 'c1', post_id: 'mock-post-1003', author: 'مریم رضایی', text: 'خیلی عالی بود، دست‌تون درد نکنه 🌷', created_time: now - 3600e3 },
  { comment_id: 'c2', post_id: 'mock-post-1003', author: 'حسین کریمی', text: 'پسرم خیلی ذوق کرد، ممنون از کادر مدرسه', created_time: now - 7200e3 },
  { comment_id: 'c3', post_id: 'mock-post-1002', author: 'زهرا احمدی', text: 'عکس‌های بیشتری از اردو می‌گذارید؟', created_time: now - 9000e3 },
];

function delay(ms = 350) {
  return new Promise((r) => setTimeout(r, ms));
}

export const mock = {
  profile,
  sendCode(phone) {
    return {
      tmp: 'mock-tmp-' + randomString(8),
      phone: phone || '989120000000',
      status: 'OK',
      phoneCodeHash: 'mock-code-hash',
      hintPassKey: null,
    };
  },
  async signIn() {
    await delay(400);
    return { auth: 'M'.repeat(32), privateKey: 'MOCK' };
  },
  profiles() {
    return [profile];
  },
  async profileInfo() {
    await delay(200);
    return { ...profile, post_count: posts.length };
  },
  async listPosts(limit = 30) {
    await delay(250);
    return posts.slice(0, limit).map((p) => ({ ...p }));
  },
  async listStories() {
    await delay(150);
    return stories.map((s) => ({ ...s }));
  },
  async createPost({ caption, kind }) {
    await delay(900);
    const post = {
      post_id: 'mock-post-' + randomString(6),
      profile_id: profile.id,
      caption: caption || '',
      post_type: kind === 'video' ? 'Video' : 'Picture',
      created_time: Date.now(),
      like_count: 0,
      comment_count: 0,
      view_count: 0,
      share_link: 'https://rubika.ir/post/mock' + randomString(5),
    };
    posts.unshift(post);
    return post;
  },
  async createStory({ kind, duration }) {
    await delay(800);
    const story = {
      story_id: 'mock-story-' + randomString(6),
      profile_id: profile.id,
      story_type: kind === 'video' ? 'Video' : 'Picture',
      created_time: Date.now(),
      view_count: 0,
      duration: duration || 15,
    };
    stories.unshift(story);
    return story;
  },
  async listComments() {
    await delay(200);
    return comments.map((c) => ({ ...c }));
  },
  async addComment({ postId, text }) {
    await delay(350);
    const c = {
      comment_id: 'c' + randomString(5),
      post_id: postId,
      author: profile.name,
      text,
      created_time: Date.now(),
    };
    comments.unshift(c);
    return c;
  },
  async updateProfile(patch) {
    await delay(300);
    Object.assign(profile, patch);
    return { ...profile };
  },
};

export default mock;
