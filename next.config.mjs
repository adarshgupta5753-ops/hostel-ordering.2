/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: '/index.php', destination: '/', permanent: false },
      { source: '/login.php', destination: '/login', permanent: false },
      { source: '/register.php', destination: '/register', permanent: false },
      { source: '/forgot_password.php', destination: '/forgot-password', permanent: false },
      { source: '/new_order.php', destination: '/new-order', permanent: false },
      { source: '/automatic_order.php', destination: '/automatic-order', permanent: false },
      { source: '/manual_order.php', destination: '/manual-order', permanent: false },
      { source: '/groups.php', destination: '/groups', permanent: false },
      { source: '/group.php', destination: '/group', permanent: false },
      { source: '/notifications.php', destination: '/notifications', permanent: false },
      { source: '/profile.php', destination: '/profile', permanent: false },
      { source: '/admin.php', destination: '/admin', permanent: false },
      { source: '/logout.php', destination: '/logout', permanent: false }
    ];
  }
};

export default nextConfig;
