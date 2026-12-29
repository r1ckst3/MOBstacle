(function () {
    'use strict';

    document.addEventListener('submit', function (event) {
        var form = event.target as Element | null;

        if (!form || (form.id !== 'admin-login-form' && form.id !== 'chat-form')) {
            return;
        }

        event.preventDefault();

        if (form.id === 'admin-login-form') {
            var input = document.getElementById('username') as HTMLInputElement | null,
                button = document.querySelector<HTMLElement>('#admin-login .play div');

            if (input && input.value && input.value.trim() && button) {
                button.click();
            }
        }
    }, true);
}());
