const key = 'gametracker.session';
const noticeKey = 'gametracker.notice';

export const session = {
  user: null,
  get token() {
    return sessionStorage.getItem(key);
  },
  set({ token, user }) {
    sessionStorage.setItem(key, token);
    this.user = user;
  },
  clear() {
    sessionStorage.removeItem(key);
    this.user = null;
  },
  setNotice(message) {
    sessionStorage.setItem(noticeKey, message);
  },
  consumeNotice() {
    const message = sessionStorage.getItem(noticeKey);
    sessionStorage.removeItem(noticeKey);
    return message;
  }
};
