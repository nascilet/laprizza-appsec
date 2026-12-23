// AA02: exposes only whether an identity is linked, never its data.
class GetExternalIdentityLinkStatusService {
    constructor({ externalIdentityRepository, externalIdentityProvider }) {
        this.externalIdentityRepository = externalIdentityRepository;
        this.externalIdentityProvider = externalIdentityProvider;
    }

    async execute(userId) {
        const linked = await this.externalIdentityRepository.findByUserId(
            userId,
            this.externalIdentityProvider.name
        );

        return { linked: Boolean(linked) };
    }
}

module.exports = GetExternalIdentityLinkStatusService;
