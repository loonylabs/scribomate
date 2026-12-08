export function OrganizationJsonLd() {
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'Scribomate',
        url: 'https://scribomate.ai',
        description: 'AI-powered book creation platform',
        foundingDate: '2024',
      },
      {
        '@type': 'SoftwareApplication',
        name: 'Scribomate',
        url: 'https://scribomate.ai',
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Web',
        description:
          'Create children\'s books, bedtime stories & audiobooks with AI. From idea to illustrated book in minutes.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'EUR',
        },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
    />
  );
}
